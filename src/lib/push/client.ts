// Browser-side Web Push glue. Talks to the existing service worker (/sw.js, registered by
// PwaProvider) and to /api/push/subscriptions. No second service worker is ever registered.

import {
  type PushEnvironment,
  base64UrlToUint8Array,
  deviceLabel,
  detectPushSupport,
  platformFromUserAgent,
} from '@/lib/push/support'
import { pushPublicKeyFor } from '@/lib/push/publicKeys'
import { useAuthStore } from '@/stores/useAuthStore'
import {
  ACTIVATION_TIMEOUTS,
  type ActivationResult,
  type ActivationUiStage,
  RegisterError,
  runActivation,
} from '@/lib/push/activation'
import { readTrace, trace } from '@/lib/push/trace'

function permissionNow(): string {
  return typeof Notification === 'undefined'
    ? 'unsupported'
    : Notification.permission
}
export function describe(result: ActivationResult): string {
  if (result.ok) return `ok${result.reusedSubscription ? ' (reused)' : ''}`
  const parts: string[] = [result.reason]
  if ('stage' in result) parts.push(`stage=${result.stage}`)
  if ('status' in result && result.status) parts.push(`status=${result.status}`)
  if ('detail' in result && result.detail) parts.push(result.detail)
  if ('message' in result && result.message) parts.push(result.message)
  return parts.join(' | ')
}

// The project's public key, chosen from the Supabase project this build talks to (see
// publicKeys.ts). No Vercel setting is involved; an unknown project gets no key (fails closed).
export const VAPID_PUBLIC_KEY =
  pushPublicKeyFor(process.env.NEXT_PUBLIC_SUPABASE_URL) ?? ''

// Is this build's public key usable? 'missing' = this build talks to a Supabase project that has
// no Food4Love push key; 'invalid' = the stored key is not a 65-byte P-256 key.
export function pushKeyStatus(): 'ok' | 'missing' | 'invalid' {
  if (!VAPID_PUBLIC_KEY) return 'missing'
  try {
    const bytes = base64UrlToUint8Array(VAPID_PUBLIC_KEY)
    return bytes.length === 65 && bytes[0] === 4 ? 'ok' : 'invalid'
  } catch {
    return 'invalid'
  }
}

// When the service worker last DISPLAYED a Food4Love push on this device (it records this after
// showNotification succeeds). This is the only evidence of display the browser gives us; a row in
// the in-app bell proves nothing about the device.
export const PUSH_DIAGNOSTICS_CACHE = 'food4love-push-diagnostics'
export const LAST_SHOWN_PATH = '/__f4l/push-last-shown'
export async function lastPushShownOnThisDevice(): Promise<{
  at: string
  id: string | null
} | null> {
  try {
    if (typeof caches === 'undefined') return null
    const cache = await caches.open(PUSH_DIAGNOSTICS_CACHE)
    const hit = await cache.match(LAST_SHOWN_PATH)
    if (!hit) return null
    const body = (await hit.json()) as { at?: unknown; id?: unknown }
    return typeof body.at === 'string'
      ? { at: body.at, id: typeof body.id === 'string' ? body.id : null }
      : null
  } catch {
    return null
  }
}
// Which account this browser's subscription was registered for, and its device row id.
const OWNER_KEY = 'food4love-push-owner'
const DEVICE_KEY = 'food4love-push-device-id'

export function readEnvironment(): PushEnvironment {
  const nav = navigator as Navigator & { standalone?: boolean }
  return {
    secureContext: window.isSecureContext,
    hasServiceWorker: 'serviceWorker' in navigator,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
    permission: 'Notification' in window ? Notification.permission : null,
    standalone:
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean(nav.standalone),
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    platform: navigator.platform ?? '',
  }
}

export function pushSupport() {
  if (typeof window === 'undefined') return 'unsupported' as const
  return detectPushSupport(readEnvironment())
}

function store(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    // private mode: the server still knows the device; only the "this device" hint is lost
  }
}
export function currentDeviceId(): string | null {
  try {
    return window.localStorage.getItem(DEVICE_KEY)
  } catch {
    return null
  }
}

// The service worker registration, once a worker is ACTIVE (pushManager.subscribe() on an
// installing or waiting worker can hang). Bounded; null when there is none or it does not activate.
async function registration(
  timeoutMs = 4000,
): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  const timer = new Promise<null>((resolve) =>
    setTimeout(() => resolve(null), timeoutMs),
  )
  const existing = await Promise.race([
    navigator.serviceWorker.getRegistration('/').catch(() => undefined),
    timer,
  ])
  if (existing?.active) return existing
  // registering / installing / updating: navigator.serviceWorker.ready resolves once one is active
  return Promise.race([navigator.serviceWorker.ready, timer])
}

export async function browserSubscription(): Promise<PushSubscription | null> {
  const reg = await registration()
  if (!reg) return null
  return Promise.race([
    reg.pushManager.getSubscription().catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
  ])
}

function sameKey(subscription: PushSubscription, key: Uint8Array) {
  const current = subscription.options?.applicationServerKey
  if (!current) return true // browser does not tell us: assume it matches
  const bytes = new Uint8Array(current)
  return bytes.length === key.length && bytes.every((b, i) => b === key[i])
}

// expectedUserId: the server refuses (409 account_changed) when the session cookie that arrives
// belongs to another account, so a slow request can never register this browser to whoever is
// signed in by the time it lands.
async function sendToServer(
  subscription: PushSubscription,
  expectedUserId: string,
  signal?: AbortSignal,
  oldEndpoint?: string | null,
): Promise<string> {
  const env = readEnvironment()
  const response = await fetch('/api/push/subscriptions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      label: deviceLabel(env),
      platform: platformFromUserAgent(env),
      installed: env.standalone,
      expectedUserId,
      ...(oldEndpoint && oldEndpoint !== subscription.endpoint
        ? { oldEndpoint }
        : {}),
    }),
  })
  const result = (await response.json().catch(() => ({}))) as {
    id?: string
    error?: string
    code?: string
  }
  if (!response.ok || !result.id)
    throw new RegisterError(
      result.code ?? `http_${response.status}`,
      response.status,
      result.error,
    )
  return result.id
}

export type EnableResult = ActivationResult

// Who started the last activation on this browser. Lets a later session finish a registration that
// the server refused or never received (for example while push was pilot-only), WITHOUT ever
// registering a browser on behalf of an account that did not opt in on it.
const PENDING_OWNER_KEY = 'food4love-push-pending-owner'

// "This account tapped Enable on this device" (for 24 hours). Lets the app finish by itself when
// the person allows notifications in the phone's settings and comes back, without asking again.
// Only ever for the account that tapped; cleared on success, on turning off, and on account switch.
const WANTS_KEY = 'food4love-push-wants-on'
const WANTS_TTL_MS = 24 * 60 * 60 * 1000
function rememberWantsOn(userId: string) {
  store(WANTS_KEY, JSON.stringify({ userId, at: Date.now() }))
}
// The signed-in member opened the steps for allowing notifications (e.g. permission was already
// blocked, so there was never an Enable tap): that is their own request, so coming back with
// permission granted finishes setting up for THIS account without another tap.
export function rememberOptIn(userId: string) {
  trace('opt-in: opened the steps')
  rememberWantsOn(userId)
}
export function wantsPushFor(userId: string | null): boolean {
  if (!userId) return false
  try {
    const raw = window.localStorage.getItem(WANTS_KEY)
    if (!raw) return false
    const value = JSON.parse(raw) as { userId?: unknown; at?: unknown }
    return (
      value.userId === userId &&
      typeof value.at === 'number' &&
      Date.now() - value.at < WANTS_TTL_MS
    )
  } catch {
    return false
  }
}
function wantsOwner(): string | null {
  try {
    const raw = window.localStorage.getItem(WANTS_KEY)
    const value = raw ? (JSON.parse(raw) as { userId?: unknown }) : null
    return typeof value?.userId === 'string' ? value.userId : null
  } catch {
    return null
  }
}
export const PUSH_REGISTERED_EVENT = 'food4love:push-registered'

function activationDeps(
  userId: string,
  onStage?: (stage: ActivationUiStage) => void,
) {
  const key = base64UrlToUint8Array(VAPID_PUBLIC_KEY)
  return {
    keyStatus: pushKeyStatus,
    permissionState: () =>
      typeof Notification === 'undefined' ? null : Notification.permission,
    // The Promise API (Chrome/Android, Firefox, Safari 15+ and iPhone home-screen apps). The
    // deprecated callback is not used. A very old Safari returns no Promise: the answer is then
    // read from Notification.permission, which runActivation watches while it waits.
    requestPermission: (): Promise<string | undefined> => {
      const answer = Notification.requestPermission() as
        Promise<NotificationPermission> | undefined
      return answer && typeof answer.then === 'function'
        ? answer
        : new Promise<undefined>(() => {})
    },
    activeRegistration: () => registration(ACTIVATION_TIMEOUTS.service_worker),
    getSubscription: (reg: ServiceWorkerRegistration) =>
      reg.pushManager.getSubscription(),
    keyMatches: (sub: PushSubscription) => sameKey(sub, key),
    unsubscribe: (sub: PushSubscription) => sub.unsubscribe(),
    subscribe: (reg: ServiceWorkerRegistration) =>
      reg.pushManager.subscribe({
        userVisibleOnly: true, // required by Chrome and Safari: every push shows a notification
        applicationServerKey: key,
      }),
    register: (sub: PushSubscription, signal: AbortSignal) =>
      sendToServer(sub, userId, signal),
    isCurrentAccount: () => useAuthStore.getState().profile?.id === userId,
    beforeSubscribe: () => store(PENDING_OWNER_KEY, userId),
    onRegistered: (deviceId: string) => {
      store(DEVICE_KEY, deviceId)
      store(OWNER_KEY, userId)
      store(PENDING_OWNER_KEY, null)
      store(WANTS_KEY, null)
      // just confirmed by the server: the daily "still in use" refresh is not due again yet
      store(REFRESHED_KEY, String(Date.now()))
    },
    onLateSuccess: () => {
      try {
        window.dispatchEvent(new Event(PUSH_REGISTERED_EVENT))
      } catch {
        // no window (tests)
      }
    },
    onStage,
    onPermissionWait: (stop: () => void) => {
      stopPermissionWait = stop
    },
    setTimer: (fn: () => void, ms: number) => setTimeout(fn, ms),
  }
}

// "No box appeared?": end the open permission wait now instead of after the time limit. It never
// asks again and never cancels the browser's own request, so a late "Allow" is still picked up
// (permission watch while waiting, and the return / permission-change check afterwards).
let stopPermissionWait: (() => void) | null = null
export function stopWaitingForPermission(): boolean {
  if (!stopPermissionWait) return false
  trace('permission: stopped waiting', 'the person saw no box')
  const stop = stopPermissionWait
  stopPermissionWait = null
  stop()
  return true
}

// MUST be called straight from a click/tap handler: when permission is still needed,
// requestPermission() is the first browser call so the tap still counts (Safari requires it).
// One attempt at a time per page: a second tap while one is running gets 'in_progress'
// (no overlapping prompts or requests). Released when the attempt resolves; every step is bounded.
let attempt: Promise<EnableResult> | null = null
export async function enablePush(
  userId: string,
  onStage?: (stage: ActivationUiStage) => void,
): Promise<EnableResult> {
  if (attempt) {
    trace('enable: refused', 'another attempt is still running')
    return { ok: false, reason: 'in_progress' }
  }
  const before = permissionNow()
  rememberWantsOn(userId) // synchronous: the permission request below still counts as the tap
  const stage = (s: ActivationUiStage) => {
    trace(`stage: ${s}`, `permission=${permissionNow()}`)
    onStage?.(s)
  }
  attempt = runActivation(activationDeps(userId, stage)).catch(
    (error: unknown): EnableResult => ({
      ok: false,
      reason: 'failed',
      message: error instanceof Error ? error.message : undefined,
    }),
  )
  // logged only AFTER runActivation started, so the request still counts as the tap
  trace('enable: start', `permission=${before}`)
  try {
    const result = await attempt
    trace(
      'enable: result',
      `${describe(result)} | permission=${permissionNow()}`,
    )
    return result
  } finally {
    attempt = null
    stopPermissionWait = null
  }
}

// The person came back to Food4Love (from the phone's settings, another app, or a sign-in).
// If THIS account asked for notifications on this device and permission is now granted, finish
// setting up WITHOUT asking again. Returns null when there is nothing to resume. Never runs for an
// account that did not tap Enable here, and the server still confirms before success is shown.
export async function resumeIfOptedIn(
  userId: string,
  onStage?: (stage: ActivationUiStage) => void,
): Promise<EnableResult | null> {
  const wants = wantsPushFor(userId)
  const permission = permissionNow()
  const sameAccount = useAuthStore.getState().profile?.id === userId
  trace(
    'resume: check',
    `permission=${permission} wants=${wants} sameAccount=${sameAccount}`,
  )
  if (!wants || permission !== 'granted' || !sameAccount) return null
  return enablePush(userId, onStage)
}

// "Check again" after the person was sent to their phone settings. It only READS the permission:
// it never asks the browser again (that is what looped on the Samsung: the old button re-ran the
// whole request, which the phone suppressed again).
//  * granted -> finish setting up now, without a prompt (the server confirms before success);
//  * denied  -> still blocked: the person must change the setting;
//  * default -> neither allowed nor blocked. A fresh request is possible, but only from a separate,
//               explicit tap ("Ask again"), never from this check.
// The tap on "Check again" is this account's own opt-in, so it is remembered for the return path.
export type RecheckOutcome =
  | { kind: 'granted'; result: EnableResult }
  | { kind: 'denied' }
  | { kind: 'still_default' }
  | { kind: 'unsupported' }
export async function recheckPermission(
  userId: string,
  onStage?: (stage: ActivationUiStage) => void,
): Promise<RecheckOutcome> {
  if (typeof Notification === 'undefined') return { kind: 'unsupported' }
  const permission = Notification.permission
  trace('recheck', `permission=${permission}`)
  if (permission === 'denied') return { kind: 'denied' }
  rememberWantsOn(userId) // finish by itself if it becomes allowed later
  if (permission !== 'granted') return { kind: 'still_default' }
  if (useAuthStore.getState().profile?.id !== userId)
    return { kind: 'granted', result: { ok: false, reason: 'account_changed' } }
  // permission is granted, so runActivation skips the request entirely
  return { kind: 'granted', result: await enablePush(userId, onStage) }
}

// May this browser's existing subscription be (re)registered for userId without a tap?
// Only if THIS account owns it, or THIS account started the activation that never completed.
function mayRecoverFor(userId: string) {
  try {
    const owner = window.localStorage.getItem(OWNER_KEY)
    const pending = window.localStorage.getItem(PENDING_OWNER_KEY)
    return owner === userId || (owner === null && pending === userId)
  } catch {
    return false
  }
}

// Re-registers this browser's EXISTING subscription for the signed-in member, without asking for
// permission again and only when mayRecoverFor() allows it. Never subscribes a browser that has no
// subscription; bounded by the same time limits as activation.
export async function resyncThisDevice(userId: string): Promise<boolean> {
  if (pushKeyStatus() !== 'ok' || !mayRecoverFor(userId)) return false
  // an activation in progress is already registering this subscription: never send it twice
  if (attempt) {
    trace('resync: skipped', 'activation in progress')
    return false
  }
  trace('resync: start')
  if (
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted'
  )
    return false
  const subscription = await browserSubscription().catch(() => null)
  if (
    !subscription ||
    !sameKey(subscription, base64UrlToUint8Array(VAPID_PUBLIC_KEY))
  )
    return false
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ACTIVATION_TIMEOUTS.server)
  try {
    const deviceId = await sendToServer(subscription, userId, controller.signal)
    activationDeps(userId).onRegistered(deviceId)
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

// Turns push off on THIS device: removes the server row, then kills the browser subscription
// (so even a missed server call ends delivery: the push service answers 410 and the row is purged).
export async function disablePush(): Promise<void> {
  const deviceId = currentDeviceId()
  if (deviceId)
    await fetch(`/api/push/subscriptions/${encodeURIComponent(deviceId)}`, {
      method: 'DELETE',
    }).catch(() => undefined)
  const subscription = await browserSubscription().catch(() => null)
  await subscription?.unsubscribe().catch(() => undefined)
  store(DEVICE_KEY, null)
  store(OWNER_KEY, null)
  store(PENDING_OWNER_KEY, null)
  store(WANTS_KEY, null)
  await clearRenewal()
}

// Called on every auth change. A browser subscription registered for a different (or no) account
// is dropped, so after sign-out or an account switch this device stops receiving the previous
// member's notifications even though the session (and so the API) is already gone.
export async function dropSubscriptionIfNotOwnedBy(userId: string | null) {
  let owner: string | null = null
  try {
    owner = window.localStorage.getItem(OWNER_KEY)
  } catch {
    owner = null
  }
  let pending: string | null = null
  try {
    pending = window.localStorage.getItem(PENDING_OWNER_KEY)
  } catch {
    pending = null
  }
  // another account's unfinished "Enable" never carries over to whoever signs in next
  const wanted = wantsOwner()
  if (wanted !== null && wanted !== userId) store(WANTS_KEY, null)
  const claimedBy = owner ?? pending
  if (claimedBy === null || claimedBy === userId) return
  const subscription = await browserSubscription().catch(() => null)
  await subscription?.unsubscribe().catch(() => undefined)
  // the previous account's "last displayed" marker must not show up for the next account
  if (typeof caches !== 'undefined')
    await caches.delete(PUSH_DIAGNOSTICS_CACHE).catch(() => false)
  store(DEVICE_KEY, null)
  store(OWNER_KEY, null)
  store(PENDING_OWNER_KEY, null)
}

// Rotation recorded by the service worker (pushsubscriptionchange), finished by the page.
const RENEWAL_PATH = '/__f4l/push-renewal'
async function readRenewal(): Promise<{ oldEndpoint: string | null } | null> {
  try {
    if (typeof caches === 'undefined') return null
    const hit = await (
      await caches.open(PUSH_DIAGNOSTICS_CACHE)
    ).match(RENEWAL_PATH)
    if (!hit) return null
    const body = (await hit.json()) as { oldEndpoint?: unknown }
    return {
      oldEndpoint:
        typeof body.oldEndpoint === 'string' ? body.oldEndpoint : null,
    }
  } catch {
    return null
  }
}
async function clearRenewal() {
  try {
    if (typeof caches !== 'undefined')
      await (await caches.open(PUSH_DIAGNOSTICS_CACHE)).delete(RENEWAL_PATH)
  } catch {
    // best effort
  }
}

// Finishes a renewal for the signed-in account, ONLY if this account opted in on this browser
// (mayRecoverFor). Never prompts: requires permission already granted. Re-subscribes silently when
// the push service dropped the subscription, swaps the old endpoint on the server (it removes only
// this account's own old row), and stores the device. Returns true when the server confirmed it.
export async function recoverRenewedSubscription(
  userId: string,
): Promise<boolean> {
  const renewal = await readRenewal()
  if (!renewal) return false
  if (!mayRecoverFor(userId)) return false // another account's browser: the sign-in guard clears it
  if (
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted' ||
    pushKeyStatus() !== 'ok'
  ) {
    await clearRenewal() // permission was withdrawn: nothing to renew
    return false
  }
  const key = base64UrlToUint8Array(VAPID_PUBLIC_KEY)
  let subscription = await browserSubscription().catch(() => null)
  if (subscription && !sameKey(subscription, key)) subscription = null
  if (!subscription) {
    const reg = await registration(ACTIVATION_TIMEOUTS.service_worker)
    if (!reg) return false
    subscription = await Promise.race([
      reg.pushManager
        .subscribe({ userVisibleOnly: true, applicationServerKey: key })
        .catch(() => null),
      new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), ACTIVATION_TIMEOUTS.subscription),
      ),
    ])
    if (!subscription) return false // marker kept: retried at the next app start
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ACTIVATION_TIMEOUTS.server)
  try {
    const deviceId = await sendToServer(
      subscription,
      userId,
      controller.signal,
      renewal.oldEndpoint,
    )
    if (useAuthStore.getState().profile?.id !== userId) return false
    activationDeps(userId).onRegistered(deviceId)
    await clearRenewal()
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

// Once a day at most, when the signed-in OWNER of this browser's subscription opens Food4Love:
// re-send the existing subscription so the server keeps the device marked as in use (cleanup
// removes devices unseen for 120 days) and re-registers it if the server no longer knows it.
// Never prompts, never subscribes a browser that has not opted in, never acts for another account.
const REFRESHED_KEY = 'food4love-push-refreshed-at'
export async function refreshOwnDevice(userId: string | null): Promise<void> {
  if (!userId) return
  try {
    if (!mayRecoverFor(userId)) return
    // a rotated subscription is finished at once, not on the daily schedule
    if (await recoverRenewedSubscription(userId)) {
      window.localStorage.setItem(REFRESHED_KEY, String(Date.now()))
      return
    }
    const owned = window.localStorage.getItem(OWNER_KEY) === userId
    const last = Number(window.localStorage.getItem(REFRESHED_KEY) ?? 0)
    // a never-completed activation is retried at every app start; an owned device once a day
    if (owned && Date.now() - last < 24 * 60 * 60 * 1000) return
    trace('app start: refresh own device', `owned=${owned}`)
    if (await resyncThisDevice(userId))
      window.localStorage.setItem(REFRESHED_KEY, String(Date.now()))
  } catch {
    // best effort: the settings page still shows the device state
  }
}

// ---------------------------------------------------------------- device report
// One block of text the member can copy from Settings and send to support. It holds every signal
// needed to see which step of turning notifications on stops on a real phone. It never contains an
// address, key, push endpoint, account id or message text (only the push service's host name).
export interface DeviceReportContext {
  panelState: string
  lastFailure: string | null
  enrolled: boolean | null
  serverKnowsThisDevice: boolean | null
  serverDeviceCount: number | null
}
export async function deviceReport(
  userId: string | null,
  context: DeviceReportContext,
): Promise<string> {
  const lines: string[] = []
  const add = (label: string, value: unknown) =>
    lines.push(`${label}: ${value === undefined ? 'n/a' : String(value)}`)
  const settle = async <T>(p: Promise<T> | undefined, ms = 3000) =>
    p === undefined
      ? undefined
      : Promise.race([
          p.catch((e: unknown) => `error ${errorText(e)}`),
          new Promise<string>((r) => setTimeout(() => r('timed out'), ms)),
        ])
  const env = readEnvironment()
  add('Food4Love report', new Date().toISOString())
  add('Build', process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 7))
  add('Browser', env.userAgent)
  add('Platform', platformFromUserAgent(env))
  add('Installed app', env.standalone)
  add('Support', detectPushSupport(env))
  add('Visible', document.visibilityState)
  add('Notification.permission', permissionNow())
  const query = await settle(
    navigator.permissions
      ?.query({ name: 'notifications' as PermissionName })
      .then((s) => s.state),
  )
  add('Permissions API', query)
  add('App key', pushKeyStatus())
  if ('serviceWorker' in navigator) {
    add(
      'Page controlled by worker',
      Boolean(navigator.serviceWorker.controller),
    )
    const reg = (await settle(navigator.serviceWorker.getRegistration('/'))) as
      ServiceWorkerRegistration | string | undefined
    if (reg && typeof reg === 'object') {
      add(
        'Worker',
        `active=${reg.active?.state ?? 'none'} waiting=${reg.waiting?.state ?? 'none'} installing=${reg.installing?.state ?? 'none'}`,
      )
      if (reg.pushManager) {
        const key = base64UrlToUint8Array(VAPID_PUBLIC_KEY)
        add(
          'Push permission (push manager)',
          await settle(
            reg.pushManager.permissionState({
              userVisibleOnly: true,
              applicationServerKey: key,
            }),
          ),
        )
        const sub = await settle(reg.pushManager.getSubscription())
        if (sub && typeof sub === 'object') {
          add('Browser subscription', 'yes')
          add('Push service', new URL(sub.endpoint).host)
          add('Made for this app key', sameKey(sub, key))
        } else add('Browser subscription', sub === null ? 'no' : sub)
      }
    } else add('Worker', reg ?? 'not registered')
  } else add('Service worker', 'unsupported')
  const mine = (v: string | null) =>
    v === null ? 'none' : v === userId ? 'this account' : 'another account'
  const local = (k: string) => {
    try {
      return window.localStorage.getItem(k)
    } catch {
      return null
    }
  }
  add('Signed in', userId !== null)
  add('Enable remembered for', mine(wantsOwner()))
  add('Wants-on still valid', wantsPushFor(userId))
  add('Device owner', mine(local(OWNER_KEY)))
  add('Unfinished attempt by', mine(local(PENDING_OWNER_KEY)))
  add('Device id stored', local(DEVICE_KEY) !== null)
  add('Attempt running now', attempt !== null)
  add('Renewal waiting', (await readRenewal()) !== null)
  add(
    'Last shown on this device',
    (await lastPushShownOnThisDevice())?.at ?? 'never',
  )
  add('Server: enrolled', context.enrolled)
  add('Server: knows this device', context.serverKnowsThisDevice)
  add('Server: devices for account', context.serverDeviceCount)
  add('Panel', context.panelState)
  add('Last failure', context.lastFailure ?? 'none')
  lines.push('--- steps (oldest first)')
  for (const e of readTrace())
    lines.push(
      `${e.t.slice(11, 19)} ${e.step}${e.detail ? ` | ${e.detail}` : ''}`,
    )
  return lines.join('\n')
}
function errorText(e: unknown) {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e)
}
