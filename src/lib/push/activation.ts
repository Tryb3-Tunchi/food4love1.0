// "Turn on notifications" as a sequence of bounded steps. Pure (no imports, no globals): the browser
// operations are passed in, so every hang and failure can be simulated in unit tests.
//
// Guarantees:
//  * every step has a time limit, so the button can never wait forever;
//  * permission is requested only if it was never granted (no repeated prompts);
//  * an existing valid subscription is reused (no duplicate devices: the server upserts by endpoint);
//  * a subscribe() that completes AFTER its time limit is not lost: it is registered in the
//    background and reported through onLateSuccess;
//  * success is reported only after the server confirmed the device;
//  * a subscription is only ever registered for the account that tapped the button: if the
//    signed-in account changes (sign-out, account switch) the attempt stops, a late subscription
//    is cancelled instead of registered, and the server refuses a request whose session is no
//    longer that account (register() sends the expected account id).

export type ActivationStage =
  'permission' | 'service_worker' | 'subscription' | 'server'

export type ActivationFailure =
  | { reason: 'denied' }
  | { reason: 'dismissed' }
  | { reason: 'no_prompt' } // the browser answered at once, without showing the person anything
  | { reason: 'key_missing' }
  | { reason: 'key_invalid' }
  | { reason: 'not_enrolled' }
  | { reason: 'enrollment_unavailable' }
  | { reason: 'service_unavailable' }
  | { reason: 'subscribe_refused'; detail?: string } // permission reads granted, phone still refuses
  | { reason: 'push_service_unavailable'; detail?: string } // the phone's push service is unreachable
  | { reason: 'timeout'; stage: ActivationStage }
  | { reason: 'register_failed'; status?: number; detail?: string }
  | { reason: 'account_changed' }
  | { reason: 'in_progress' }
  | { reason: 'failed'; message?: string }

export type ActivationResult =
  | { ok: true; deviceId: string; reusedSubscription: boolean }
  | ({ ok: false } & ActivationFailure)

export interface ActivationDeps<Reg, Sub> {
  keyStatus: () => 'ok' | 'missing' | 'invalid'
  permissionState: () => 'default' | 'granted' | 'denied' | null
  requestPermission: () => Promise<string | undefined>
  activeRegistration: () => Promise<Reg | null>
  getSubscription: (reg: Reg) => Promise<Sub | null>
  keyMatches: (sub: Sub) => boolean
  unsubscribe: (sub: Sub) => Promise<unknown>
  subscribe: (reg: Reg) => Promise<Sub>
  // resolves with the device id, or throws RegisterError
  register: (sub: Sub, signal: AbortSignal) => Promise<string>
  beforeSubscribe: () => void // e.g. remember which account started this attempt
  // is the account that started this attempt still the one signed in here?
  isCurrentAccount: () => boolean
  onRegistered: (deviceId: string) => void
  onLateSuccess: (deviceId: string) => void
  onStage?: (stage: ActivationUiStage) => void // what the button says
  // receives a function that ends the permission wait at once ("No box appeared?"); the result is
  // the same as reaching the time limit, and a later "Allow" is still noticed by the app
  onPermissionWait?: (stopWaiting: () => void) => void
  setTimer: (fn: () => void, ms: number) => unknown
  now?: () => number
}

export class RegisterError extends Error {
  code: string
  status: number
  constructor(code: string, status: number, message?: string) {
    super(message ?? code)
    this.code = code
    this.status = status
  }
}

// Per-step limits, plus ONE overall budget for everything after the permission answer, so the
// member waits at most ~25 s once they have tapped Allow (or immediately, when already granted).
// The prompt has its own limit: it waits for a person, and cutting it short would not stop it.
export type ActivationUiStage = 'permission' | 'permission_slow' | 'setting_up'

export const ACTIVATION_TIMEOUTS = {
  permission: 15_000,
  // still no answer after this long: explain what to do if no permission box is visible
  permission_hint: 4_000,
  service_worker: 8_000,
  subscription: 15_000, // the push service (FCM/APNs/Mozilla) can be slow on mobile networks
  server: 12_000,
  after_permission: 25_000,
} as const

const TIMED_OUT = Symbol('timed out')
// how often the real permission state is re-read while the request is pending
const PERMISSION_POLL_MS = 1_000
// an answer faster than this was not a person reading a prompt: the browser suppressed it
const NO_PROMPT_MS = 800

function within<T>(
  promise: Promise<T>,
  ms: number,
  setTimer: ActivationDeps<unknown, unknown>['setTimer'],
): Promise<T | typeof TIMED_OUT> {
  return Promise.race([
    promise,
    new Promise<typeof TIMED_OUT>((resolve) =>
      setTimer(() => resolve(TIMED_OUT), ms),
    ),
  ])
}

function failureFromRegister(error: unknown): ActivationFailure {
  if (error instanceof RegisterError) {
    if (error.code === 'not_enrolled') return { reason: 'not_enrolled' }
    if (error.code === 'account_changed') return { reason: 'account_changed' }
    if (error.code === 'enrollment_unavailable')
      return { reason: 'enrollment_unavailable' }
    return {
      reason: 'register_failed',
      status: error.status,
      detail: error.code,
    }
  }
  return { reason: 'register_failed', detail: errorSummary(error) }
}

// The browser's own reason for refusing subscribe() is KEPT (it used to be thrown away, so a
// refusal on a real phone could not be told apart from any other failure):
//  * NotAllowedError: the browser or the phone still blocks notifications for this app, even when
//    the page's permission reads "granted" (e.g. Android's per-app switch, Chrome's site setting);
//  * AbortError: the phone's push service could not be reached (no connection, Google Play
//    services missing or restricted).
export function errorSummary(error: unknown): string {
  if (error && typeof error === 'object') {
    const e = error as { name?: unknown; message?: unknown }
    const name = typeof e.name === 'string' ? e.name : 'Error'
    const message = typeof e.message === 'string' ? e.message : ''
    // never an address or key: only the browser's short reason
    return `${name}: ${message}`
      .replace(/https?:\/\/\S+/g, '[url]')
      .slice(0, 160)
  }
  return String(error).slice(0, 160)
}
function failureFromSubscribe(error: unknown): ActivationFailure {
  const detail = errorSummary(error)
  const name =
    error && typeof error === 'object'
      ? (error as { name?: unknown }).name
      : undefined
  if (name === 'NotAllowedError') return { reason: 'subscribe_refused', detail }
  if (name === 'AbortError')
    return { reason: 'push_service_unavailable', detail }
  return { reason: 'failed', message: `subscribe: ${detail}` }
}

export async function runActivation<Reg, Sub>(
  deps: ActivationDeps<Reg, Sub>,
  timeouts: {
    [K in keyof typeof ACTIVATION_TIMEOUTS]: number
  } = ACTIVATION_TIMEOUTS,
): Promise<ActivationResult> {
  const keys = deps.keyStatus()
  if (keys === 'missing') return { ok: false, reason: 'key_missing' }
  if (keys === 'invalid') return { ok: false, reason: 'key_invalid' }

  // 1. permission: never re-prompt once granted
  const permission = deps.permissionState()
  if (permission === 'denied') return { ok: false, reason: 'denied' }
  if (permission !== 'granted') {
    deps.onStage?.('permission')
    const now = deps.now ?? Date.now
    const askedAt = now()
    // called synchronously from the tap (no await before it), so the browser still sees the gesture
    const asked = deps.requestPermission().catch(() => undefined)
    // The request can stay pending for ever when the browser shows no prompt (Chrome's quiet
    // permission UI has no address bar to sit in inside an installed app) or when the person
    // allows notifications in the phone's settings instead. So the REAL state is watched too.
    const answer = await new Promise<
      string | null | undefined | typeof TIMED_OUT
    >((resolve) => {
      let settled = false
      const finish = (value: string | null | undefined | typeof TIMED_OUT) => {
        if (settled) return
        settled = true
        resolve(value)
      }
      void asked.then((value) => finish(value ?? deps.permissionState()))
      const poll = () => {
        if (settled) return
        const state = deps.permissionState()
        if (state === 'granted' || state === 'denied') finish(state)
        else deps.setTimer(poll, PERMISSION_POLL_MS)
      }
      deps.setTimer(poll, PERMISSION_POLL_MS)
      deps.setTimer(() => {
        if (!settled) deps.onStage?.('permission_slow')
      }, timeouts.permission_hint)
      deps.setTimer(() => finish(TIMED_OUT), timeouts.permission)
      deps.onPermissionWait?.(() => finish(TIMED_OUT))
    })
    if (answer === TIMED_OUT)
      return { ok: false, reason: 'timeout', stage: 'permission' }
    if (answer === 'denied') return { ok: false, reason: 'denied' }
    if (answer !== 'granted')
      return now() - askedAt < NO_PROMPT_MS
        ? { ok: false, reason: 'no_prompt' }
        : { ok: false, reason: 'dismissed' }
  }

  deps.onStage?.('setting_up')
  const clock = deps.now ?? Date.now
  const deadline = clock() + timeouts.after_permission
  // each later step gets its own limit, never more than what is left of the overall budget
  const limit = (step: number) =>
    Math.max(0, Math.min(step, deadline - clock()))

  // 2. an ACTIVE service worker (subscribe() on an installing/waiting one can hang)
  const reg = await within(
    deps.activeRegistration().catch(() => null),
    limit(timeouts.service_worker),
    deps.setTimer,
  )
  if (reg === TIMED_OUT)
    return { ok: false, reason: 'timeout', stage: 'service_worker' }
  if (!reg) return { ok: false, reason: 'service_unavailable' }

  // 3. reuse a valid existing subscription, otherwise subscribe
  let reused = false
  const existing = await within(
    deps.getSubscription(reg).catch(() => null),
    limit(timeouts.subscription),
    deps.setTimer,
  )
  if (existing === TIMED_OUT)
    return { ok: false, reason: 'timeout', stage: 'subscription' }
  let subscription: Sub | null = existing
  if (subscription && !deps.keyMatches(subscription)) {
    // made for another key (staging vs production, rotation): unusable
    await within(
      deps.unsubscribe(subscription).catch(() => undefined),
      limit(timeouts.subscription),
      deps.setTimer,
    )
    subscription = null
  }
  deps.beforeSubscribe()
  if (subscription) reused = true
  else {
    const pending = deps.subscribe(reg)
    let refusal: unknown = null
    const made = await within(
      pending.catch((error: unknown) => {
        refusal = error
        return null
      }),
      limit(timeouts.subscription),
      deps.setTimer,
    )
    if (made === TIMED_OUT) {
      // finish quietly if the browser completes later; never lose a valid subscription
      // (the UI has already shown the timeout; this only ever adds the device, never a success toast)
      void pending
        .then(async (late) => {
          if (!deps.isCurrentAccount()) {
            // the member signed out or switched account: this subscription is nobody's now
            await deps.unsubscribe(late).catch(() => undefined)
            return
          }
          const controller = new AbortController()
          const done = await within(
            deps.register(late, controller.signal),
            timeouts.server,
            deps.setTimer,
          )
          if (done === TIMED_OUT) {
            controller.abort()
            return // the next app start retries (pending marker), without a prompt
          }
          if (!deps.isCurrentAccount()) return
          deps.onRegistered(done)
          deps.onLateSuccess(done)
        })
        .catch(() => undefined)
      return { ok: false, reason: 'timeout', stage: 'subscription' }
    }
    if (!made) return { ok: false, ...failureFromSubscribe(refusal) }
    subscription = made
  }

  // 4. the server confirms the device (idempotent: same endpoint = same row)
  if (!deps.isCurrentAccount()) return { ok: false, reason: 'account_changed' }
  const controller = new AbortController()
  const registered = await within(
    deps.register(subscription, controller.signal).then(
      (id) => ({ id }),
      (error: unknown) => ({ error }),
    ),
    limit(timeouts.server),
    deps.setTimer,
  )
  if (registered === TIMED_OUT) {
    // the request is cancelled; a retry re-sends the same subscription (server upserts by endpoint)
    controller.abort()
    return { ok: false, reason: 'timeout', stage: 'server' }
  }
  if ('error' in registered)
    return { ok: false, ...failureFromRegister(registered.error) }
  // signed out / switched while the request was in flight: never report success to the new session
  if (!deps.isCurrentAccount()) return { ok: false, reason: 'account_changed' }
  deps.onRegistered(registered.id)
  return { ok: true, deviceId: registered.id, reusedSubscription: reused }
}

export const ALLOW_IN_SETTINGS =
  'Allow notifications for Food4Love in your phone settings, then come back to Food4Love.'

// What the member sees for each outcome (plain language; reflects the real failure).
export function activationMessage(result: ActivationResult): string {
  if (result.ok) return 'Notifications are on for this device.'
  switch (result.reason) {
    case 'denied':
      return 'Notifications are blocked for Food4Love. Allow them in your browser or phone settings, then try again.'
    case 'no_prompt':
      return `Your browser did not show the permission box, so tapping again will not help. ${ALLOW_IN_SETTINGS}`
    case 'dismissed':
      return 'Notifications were not turned on. Tap the button again and choose Allow.'
    case 'key_missing':
    case 'key_invalid':
      return 'Notifications are not available on this version of Food4Love.'
    case 'not_enrolled':
      return 'Notifications are not available for your account yet.'
    case 'enrollment_unavailable':
      return 'Could not check notification access. Please try again in a moment.'
    case 'service_unavailable':
      return 'Food4Love is still starting up on this device. Close it completely, open it again and try again.'
    case 'subscribe_refused':
      return 'Permission looks allowed, but this device is still blocking Food4Love notifications.'
    case 'push_service_unavailable':
      return "Your phone's notification service could not be reached. Check your internet connection and try again."
    case 'timeout':
      return result.stage === 'permission'
        ? `No answer to the permission request. If no permission box appeared, your phone is hiding it. ${ALLOW_IN_SETTINGS}`
        : result.stage === 'service_worker'
          ? 'Food4Love took too long to start up on this device. Close it completely, open it again and try again.'
          : result.stage === 'subscription'
            ? 'Your phone took too long to answer. Try again; if it finishes later, notifications turn on by themselves.'
            : 'The connection timed out while saving this device. Try again.'
    case 'account_changed':
      return 'You signed in with a different account while notifications were being turned on. Nothing was changed; please try again.'
    case 'in_progress':
      return 'Notifications are already being turned on. Please wait a moment.'
    case 'register_failed':
      return 'Food4Love could not save this device just now. Try again in a moment.'
    default:
      return 'Notifications could not be turned on just now. Try again in a moment.'
  }
}
