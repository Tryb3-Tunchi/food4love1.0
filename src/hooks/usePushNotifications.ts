'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/useAuthStore'
import {
  type EnableResult,
  browserSubscription,
  currentDeviceId,
  disablePush,
  enablePush,
  lastPushShownOnThisDevice,
  pushKeyStatus,
  pushSupport,
  PUSH_REGISTERED_EVENT,
  recheckPermission,
  resumeIfOptedIn,
  resyncThisDevice,
  wantsPushFor,
} from '@/lib/push/client'
import type { PushSupport } from '@/lib/push/support'
import type { ActivationUiStage } from '@/lib/push/activation'
import type { RecheckState } from '@/lib/push/activationView'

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
  const [askedAgain, setAskedAgain] = useState(false)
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
  useEffect(() => {
    if (
      resyncTried.current ||
      !userId ||
      !browserSubscribed ||
      permission !== 'granted' ||
      devices.data?.enrolled !== true ||
      serverKnowsThisDevice !== false
    )
      return
    resyncTried.current = true
    void resyncThisDevice(userId).then(async (ok) => {
      if (!ok) return
      await refreshLocal()
      await reloadDevices()
    })
  }, [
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

  // Keep this call synchronous up to enablePush(): the permission prompt needs the tap.
  // Every step inside enablePush() is time-limited; the button is released as soon as the result
  // is known, and the settings refresh runs in the background so it can never hold the button.
  // One runner for a tap and for an automatic resume. The tap path stays synchronous up to
  // enablePush() so the permission request still counts as the tap.
  const run = async (
    id: string,
    mode: 'tap' | 'resume',
  ): Promise<EnableResult | null> => {
    setBusy(true)
    setLastFailure(null)
    setRecheck(null)
    try {
      const result =
        mode === 'resume'
          ? await resumeIfOptedIn(id)
          : await enablePush(id, setBusyStage)
      settle(result)
      return result
    } finally {
      release()
    }
  }
  const settle = (result: EnableResult | null) => {
    if (result && !result.ok && result.reason !== 'in_progress')
      setLastFailure(result)
    if (result?.ok) onEnabledRef.current?.()
  }
  const release = () => {
    setBusy(false)
    setBusyStage(null)
    void refreshLocal().catch(() => undefined)
    void reloadDevices()
  }

  // Enable (first tap) and Try again (a failure that was not about permission): the same request,
  // which asks for permission only if it was never decided.
  const turnOn = async (): Promise<EnableResult> => {
    if (!userId) return { ok: false, reason: 'failed' }
    return (await run(userId, 'tap')) ?? { ok: false, reason: 'failed' }
  }

  // Check again: READ the permission, never ask. Granted -> finish setup; otherwise explain.
  const recheck = async (): Promise<void> => {
    if (!userId || busyRef.current) return
    setBusy(true)
    try {
      const outcome = await recheckPermission(userId, setBusyStage)
      if (outcome.kind === 'granted') {
        setRecheck(null)
        setLastFailure(null)
        settle(outcome.result)
      } else if (outcome.kind !== 'unsupported') setRecheck(outcome.kind)
    } finally {
      release()
    }
  }

  // Ask me again: a fresh request from its own tap, offered only while permission is undecided,
  // and only once per visit, so a phone that suppresses the prompt cannot trap anyone in a loop.
  const askAgain = async (): Promise<EnableResult> => {
    setAskedAgain(true)
    return turnOn()
  }

  // Coming back to Food4Love (from the phone's settings, another app, the lock screen): re-read the
  // permission and, if THIS account tapped Enable here and permission is now granted, finish
  // setting up without asking again. Also reacts to the browser's own permission-change event.
  const busyRef = useRef(false)
  busyRef.current = busy
  useEffect(() => {
    if (!userId || typeof window === 'undefined') return
    const check = () => {
      if (document.visibilityState !== 'visible') return
      void refreshLocal().catch(() => undefined)
      if (busyRef.current || !wantsPushFor(userId)) return
      if (
        typeof Notification === 'undefined' ||
        Notification.permission !== 'granted'
      )
        return
      void run(userId, 'resume')
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    let status: PermissionStatus | null = null
    navigator.permissions
      ?.query({ name: 'notifications' as PermissionName })
      .then((s) => {
        status = s
        s.addEventListener('change', check)
      })
      .catch(() => undefined)
    check() // e.g. the page was reloaded after the setting changed
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      status?.removeEventListener('change', check)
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
    mayAskAgain: !askedAgain,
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
    refresh: async () => {
      await refreshLocal()
      await reloadDevices()
    },
    turnOn,
    recheck,
    askAgain,
    turnOff,
    removeDevice,
    sendTest,
  }
}
