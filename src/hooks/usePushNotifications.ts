'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/useAuthStore'
import {
  type EnableResult,
  browserSubscription,
  currentDeviceId,
  describe,
  deviceReport,
  disablePush,
  enablePush,
  lastPushShownOnThisDevice,
  pushKeyStatus,
  pushSupport,
  PUSH_REGISTERED_EVENT,
  recheckPermission,
  stopWaitingForPermission,
  rememberOptIn,
  resumeIfOptedIn,
  resyncThisDevice,
  wantsPushFor,
} from '@/lib/push/client'
import type { PushSupport } from '@/lib/push/support'
import type { ActivationUiStage } from '@/lib/push/activation'
import {
  type RecheckState,
  isPermissionFailure,
} from '@/lib/push/activationView'
import { trace } from '@/lib/push/trace'

export interface PushDeliveryState {
  status: string
  http_status: number | null
  error_code: string | null
  created_at: string
  sent_at: string | null
}

export interface PushDevice {
  id: string
  label: string | null
  platform: string
  installed: boolean
  created_at: string
  last_success_at: string | null
  latest_delivery?: PushDeliveryState | null
}

interface DevicesResponse {
  devices: PushDevice[]
  enrolled: boolean
  keyOnServer: boolean | null
}

async function loadDevices(): Promise<DevicesResponse> {
  const response = await fetch('/api/push/subscriptions', { cache: 'no-store' })
  if (!response.ok) throw new Error('Could not load devices')
  const body = (await response.json()) as {
    devices?: PushDevice[]
    enrolled?: boolean
    server?: { publicKeyConfigured?: boolean }
  }
  return {
    devices: body.devices ?? [],
    enrolled: body.enrolled === true,
    keyOnServer:
      typeof body.server?.publicKeyConfigured === 'boolean'
        ? body.server.publicKeyConfigured
        : null,
  }
}

export function usePushNotifications(options: { onEnabled?: () => void } = {}) {
  const userId = useAuthStore((state) => state.profile?.id ?? null)
  const queryClient = useQueryClient()
  const [support, setSupport] = useState<PushSupport | 'checking'>('checking')
  const [onHere, setOnHere] = useState(false)
  const [browserSubscribed, setBrowserSubscribed] = useState(false)
  const [permission, setPermission] = useState<
    'default' | 'granted' | 'denied' | null
  >(null)
  const [serviceWorkerActive, setServiceWorkerActive] = useState<
    boolean | null
  >(null)
  const [lastShownAt, setLastShownAt] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [busyStage, setBusyStage] = useState<ActivationUiStage | null>(null)
  // the last failed attempt stays on screen (not only a toast) until the next attempt or success
  const [lastFailure, setLastFailure] = useState<EnableResult | null>(null)
  const [recheckResult, setRecheck] = useState<RecheckState>(null)
  const [permissionFailures, setPermissionFailures] = useState(0)
  const onEnabledRef = useRef(options.onEnabled)
  onEnabledRef.current = options.onEnabled
  const resyncTried = useRef(false)

  const refreshLocal = useCallback(async () => {
    setSupport(pushSupport())
    setPermission(
      typeof Notification === 'undefined' ? null : Notification.permission,
    )
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker
        .getRegistration('/')
        .catch(() => undefined)
      setServiceWorkerActive(Boolean(reg?.active))
    } else setServiceWorkerActive(false)
    const subscription = await browserSubscription().catch(() => null)
    setBrowserSubscribed(Boolean(subscription))
    setOnHere(Boolean(subscription) && currentDeviceId() !== null)
    setLastShownAt((await lastPushShownOnThisDevice())?.at ?? null)
  }, [])

  useEffect(() => {
    void refreshLocal()
  }, [refreshLocal])

  const devices = useQuery({
    queryKey: ['push-devices', userId],
    queryFn: loadDevices,
    enabled: !!userId,
  })
  const reloadDevices = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['push-devices', userId] }),
    [queryClient, userId],
  )

  const thisDeviceId = typeof window === 'undefined' ? null : currentDeviceId()
  const serverDevices = devices.data?.devices
  const serverKnowsThisDevice =
    serverDevices === undefined
      ? null
      : thisDeviceId !== null &&
        serverDevices.some((d) => d.id === thisDeviceId)

  // Self-heal once per visit: the browser still holds a valid subscription (permission granted)
  // but the server no longer lists this device (expired endpoint cleaned up, removed from another
  // device, or registered under a previous key). Re-register it silently; no new prompt.
  // Never while an activation is running: that attempt is already registering the same
  // subscription (seen in the journey test as a second, redundant registration).
  useEffect(() => {
    if (
      resyncTried.current ||
      busy ||
      !userId ||
      !browserSubscribed ||
      permission !== 'granted' ||
      devices.data?.enrolled !== true ||
      serverKnowsThisDevice !== false
    )
      return
    resyncTried.current = true
    trace('self-heal: re-register', 'server does not list this device')
    void resyncThisDevice(userId).then(async (ok) => {
      if (!ok) return
      await refreshLocal()
      await reloadDevices()
    })
  }, [
    busy,
    userId,
    browserSubscribed,
    permission,
    devices.data?.enrolled,
    serverKnowsThisDevice,
    refreshLocal,
    reloadDevices,
  ])

  // A subscription that finished after its time limit was registered in the background
  // (see runActivation): show the new state without a reload.
  useEffect(() => {
    const onRegistered = () => {
      void refreshLocal()
      void reloadDevices()
    }
    window.addEventListener(PUSH_REGISTERED_EVENT, onRegistered)
    return () => window.removeEventListener(PUSH_REGISTERED_EVENT, onRegistered)
  }, [refreshLocal, reloadDevices])

  // ONE activation at a time on this screen. The guard is a ref set synchronously: returning to the
  // app fires visibilitychange, focus and pageshow together, and a state flag is only updated on
  // the next render. Before this, a second resume started, got 'in_progress' and its cleanup
  // cleared the busy state while the first attempt was still running (spinner and buttons flickered).
  const busyRef = useRef(false)
  const lastFailureRef = useRef<EnableResult | null>(null)
  lastFailureRef.current = lastFailure
  const begin = () => {
    if (busyRef.current) return false
    busyRef.current = true
    setBusy(true)
    return true
  }
  const release = () => {
    busyRef.current = false
    setBusy(false)
    setBusyStage(null)
    void refreshLocal().catch(() => undefined)
    void reloadDevices()
  }
  const settle = (result: EnableResult | null) => {
    if (result && !result.ok && result.reason !== 'in_progress') {
      setLastFailure(result)
      if (isPermissionFailure(result)) setPermissionFailures((n) => n + 1)
    }
    if (result?.ok) {
      // just confirmed by the server: the self-heal below must not re-send it while the device
      // list is still being reloaded
      resyncTried.current = true
      setLastFailure(null)
      setRecheck(null)
      onEnabledRef.current?.()
    }
  }

  // Keep the tap path synchronous up to enablePush(): the permission request must count as the tap.
  // Every step inside enablePush() is time-limited; the settings refresh runs in the background.
  const run = async (
    id: string,
    mode: 'tap' | 'resume',
  ): Promise<EnableResult | null> => {
    if (!begin()) return null
    if (mode === 'tap') {
      setLastFailure(null)
      setRecheck(null)
    }
    try {
      const result =
        mode === 'resume'
          ? await resumeIfOptedIn(id, setBusyStage)
          : await enablePush(id, setBusyStage)
      if (mode === 'resume' && result) {
        // a resume only runs with permission granted: old permission warnings no longer apply
        setRecheck(null)
        if (!result.ok && !isPermissionFailure(result)) setLastFailure(result)
        else if (result.ok) settle(result)
      } else settle(result)
      return result
    } finally {
      release()
    }
  }

  // Enable (first tap): asks for permission only if it was never decided.
  const turnOn = async (): Promise<EnableResult> => {
    if (!userId) return { ok: false, reason: 'failed' }
    return (await run(userId, 'tap')) ?? { ok: false, reason: 'in_progress' }
  }

  // Check again: READ the permission, never ask. Granted -> finish setup; otherwise explain.
  const recheck = async (): Promise<void> => {
    if (!userId || !begin()) return
    try {
      const outcome = await recheckPermission(userId, setBusyStage)
      if (outcome.kind === 'granted') {
        setRecheck(null)
        if (outcome.result.ok) settle(outcome.result)
        else if (outcome.result.reason !== 'in_progress')
          setLastFailure(outcome.result)
      } else if (outcome.kind !== 'unsupported') setRecheck(outcome.kind)
    } finally {
      release()
    }
  }

  // Try again: offered for setup failures. It must never become a permission request: if the
  // permission is not granted any more, it only re-checks.
  const retry = async (): Promise<void> => {
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    )
      await turnOn()
    else await recheck()
  }

  // Allow notifications (after coming back, or after the box was closed): a fresh request from its
  // own tap. Offered only while the permission is undecided and fewer than two permission attempts
  // failed on this screen, so a phone that suppresses the box cannot trap anyone in a loop.
  const askAgain = async (): Promise<EnableResult> => turnOn()

  // the member opened the steps for allowing notifications: their own request for this device
  // "No box appeared?": stop waiting now; the panel then shows how to allow notifications
  const stopWaiting = () => {
    stopWaitingForPermission()
  }

  const noteOptIn = () => {
    if (userId) rememberOptIn(userId)
  }

  // Coming back to Food4Love (from the phone's settings, another app, the lock screen):
  //  * re-read the permission at once;
  //  * granted, and THIS account tapped Enable here -> finish setting up automatically (no prompt);
  //  * still not granted after a permission problem -> show what is still needed, without the
  //    person having to press "Check again" (denied = the browser's own setting; undecided = one
  //    more tap on Allow notifications).
  // Also reacts to the browser's permission-change event, and to a return that happened while an
  // attempt was still running (handled as soon as that attempt ends).
  const awayRef = useRef(false)
  const returnedDuringBusy = useRef(false)
  const onReturn = (id: string) => {
    void refreshLocal().catch(() => undefined)
    if (busyRef.current) {
      returnedDuringBusy.current = true
      return
    }
    const live =
      typeof Notification === 'undefined' ? null : Notification.permission
    trace('return', `permission=${live} wants=${wantsPushFor(id)}`)
    if (live === 'granted') {
      if (wantsPushFor(id)) void run(id, 'resume')
      return
    }
    if (isPermissionFailure(lastFailureRef.current) || live === 'denied')
      setRecheck(live === 'denied' ? 'denied' : 'still_default')
  }
  const onReturnRef = useRef(onReturn)
  onReturnRef.current = onReturn
  useEffect(() => {
    if (!busy && returnedDuringBusy.current && userId) {
      returnedDuringBusy.current = false
      onReturnRef.current(userId)
    }
  }, [busy, userId])
  useEffect(() => {
    if (!userId || typeof window === 'undefined') return
    const check = () => {
      if (document.visibilityState !== 'visible') {
        awayRef.current = true
        return
      }
      const cameBack = awayRef.current
      awayRef.current = false
      // a focus/pageshow without having left only refreshes; a real return re-evaluates
      if (cameBack) onReturnRef.current(userId)
      else {
        void refreshLocal().catch(() => undefined)
        if (
          !busyRef.current &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted' &&
          wantsPushFor(userId)
        )
          void run(userId, 'resume')
      }
    }
    const onPermissionChange = () => onReturnRef.current(userId)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    let status: PermissionStatus | null = null
    navigator.permissions
      ?.query({ name: 'notifications' as PermissionName })
      .then((s) => {
        status = s
        s.addEventListener('change', onPermissionChange)
      })
      .catch(() => undefined)
    check() // e.g. the app was reopened after the setting changed
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      status?.removeEventListener('change', onPermissionChange)
    }
    // run/refreshLocal are stable enough for this listener; re-subscribing on userId change is what matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const turnOff = async () => {
    setBusy(true)
    try {
      await disablePush()
      await refreshLocal()
      await reloadDevices()
    } finally {
      setBusy(false)
    }
  }

  const removeDevice = async (id: string): Promise<boolean> => {
    if (id === currentDeviceId()) {
      await turnOff()
      return true
    }
    const response = await fetch(
      `/api/push/subscriptions/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    )
    await reloadDevices()
    return response.ok
  }

  // Sends a test, then follows it for up to ~30 s: queued -> accepted by the push service ->
  // displayed by this device. Each stage is reported only when it has really happened.
  const sendTest = async (): Promise<string | null> => {
    const response = await fetch('/api/push/test', { method: 'POST' })
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as {
        error?: string
      }
      return body.error ?? 'Could not send a test notification'
    }
    for (let i = 0; i < 15; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
      await reloadDevices()
      setLastShownAt((await lastPushShownOnThisDevice())?.at ?? null)
      const mine = queryClient
        .getQueryData<DevicesResponse>(['push-devices', userId])
        ?.devices.find((d) => d.id === currentDeviceId())
      const shown = await lastPushShownOnThisDevice()
      if (
        mine?.latest_delivery &&
        mine.latest_delivery.status !== 'queued' &&
        mine.latest_delivery.status !== 'sending' &&
        (mine.latest_delivery.status !== 'sent' ||
          (shown &&
            Date.parse(shown.at) >=
              Date.parse(mine.latest_delivery.created_at) - 1000))
      )
        break
    }
    return null
  }

  const thisDevice = serverDevices?.find((d) => d.id === thisDeviceId)
  return {
    support,
    // local evidence only (subscription + stored id); the panel also needs serverConfirmed
    onHere,
    // the server lists this device for this account. null while loading; a failed load counts as
    // "not confirmed", so an old local id alone never shows as connected
    serverConfirmed: devices.isError ? false : serverKnowsThisDevice,
    shownHere: lastShownAt !== null,
    busy,
    busyStage,
    lastFailure,
    recheckResult,
    permissionFailures,
    permission,
    devices: serverDevices ?? [],
    devicesError: devices.isError,
    // false until the server says this member is in the push pilot (fails closed)
    enrolled: devices.data?.enrolled === true,
    enrolledKnown: devices.data !== undefined,
    devicesLoading: devices.isLoading,
    thisDeviceId,
    diagnostics: {
      support,
      keyInApp: pushKeyStatus(),
      keyOnServer: devices.data?.keyOnServer ?? null,
      enrolled: devices.data ? devices.data.enrolled : null,
      permission,
      serviceWorkerActive,
      browserSubscribed,
      serverKnowsThisDevice,
      latestDelivery: thisDevice?.latest_delivery ?? null,
      lastShownAt,
    },
    // everything needed to see where activation stops on a real phone (no addresses or ids)
    deviceReport: (panelState: string) =>
      deviceReport(userId, {
        panelState,
        lastFailure: lastFailure ? describe(lastFailure) : null,
        enrolled: devices.data ? devices.data.enrolled : null,
        serverKnowsThisDevice,
        serverDeviceCount: serverDevices?.length ?? null,
      }),
    refresh: async () => {
      await refreshLocal()
      await reloadDevices()
    },
    turnOn,
    recheck,
    retry,
    askAgain,
    noteOptIn,
    stopWaiting,
    turnOff,
    removeDevice,
    sendTest,
  }
}
