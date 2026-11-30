'use client'

import * as Switch from '@radix-ui/react-switch'
import { useEffect, useRef, useState } from 'react'
import {
  type DeviceAction,
  deviceKind,
  deviceView,
} from '@/lib/push/activationView'
import { readEnvironment } from '@/lib/push/client'
import { platformFromUserAgent } from '@/lib/push/support'
import toast from 'react-hot-toast'
import {
  BellOff,
  BellRing,
  CheckCircle2,
  Laptop,
  Loader2,
  RefreshCw,
  Smartphone,
  Trash2,
} from 'lucide-react'
import { updateProfile } from '@/services/profiles'
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/services/notifications'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePushNotifications } from '@/hooks/usePushNotifications'
import { PushDiagnosticsPanel } from '@/components/notifications/PushDiagnosticsPanel'
import type { PushPreferences } from '@/types/db'

type PushKey = Exclude<keyof PushPreferences, 'enabled'>

const categoryOptions: Array<{
  key: PushKey
  title: string
  description: string
}> = [
  { key: 'messages', title: 'Messages', description: 'New chat messages' },
  {
    key: 'matches',
    title: 'Matches and likes',
    description: 'New matches, likes and requests',
  },
  {
    key: 'bookings',
    title: 'Bookings',
    description: 'Requests, confirmations, changes and payments',
  },
  {
    key: 'verification',
    title: 'Verification',
    description: 'Updates about cook verification',
  },
  { key: 'stories', title: 'Stories', description: 'Activity on stories' },
  {
    key: 'updates',
    title: 'Other updates',
    description: 'Rewards, reviews and Food4Love announcements',
  },
]

const switchClass =
  'relative h-6 w-11 shrink-0 rounded-full bg-[var(--border)] outline-none transition focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 disabled:opacity-60 data-[state=checked]:bg-[var(--accent)]'
const thumbClass =
  'block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[22px]'

function lastDelivered(value: string | null) {
  if (!value) return 'No notification delivered yet'
  return `Last delivered ${new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))}`
}

export function PushNotificationSettings() {
  const profile = useAuthStore((state) => state.profile)
  const updateStore = useAuthStore((state) => state.updateProfile)
  // set below, once the preference helpers exist (hooks must run before the early return)
  const onEnabled = useRef<() => void>(() => undefined)
  const push = usePushNotifications({ onEnabled: () => onEnabled.current() })
  const [saving, setSaving] = useState<string | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [showSteps, setShowSteps] = useState(false)
  const view = deviceView({
    support: push.support,
    enrolledKnown: push.enrolledKnown,
    enrolled: push.enrolled,
    onHere: push.onHere,
    serverConfirmed: push.serverConfirmed,
    busy: push.busy,
    busyStage: push.busyStage,
    permission: push.permission,
    lastFailure: push.lastFailure,
    recheck: push.recheckResult,
    shownHere: push.shownHere,
    mayAskAgain: push.mayAskAgain,
    device:
      typeof window === 'undefined'
        ? 'computer'
        : deviceKind(
            platformFromUserAgent(readEnvironment()),
            readEnvironment().standalone,
          ),
  })
  // Instructions and errors stay on screen: bring them into view above the bottom navigation.
  useEffect(() => {
    if (view.important)
      panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [view.important, view.state])

  if (!profile) return null
  const preferences = {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    ...profile.notification_preferences,
  }
  const pushPrefs: PushPreferences = preferences.push ?? {}
  const allowed = pushPrefs.enabled !== false

  const savePush = async (key: keyof PushPreferences, checked: boolean) => {
    if (saving) return
    setSaving(key)
    try {
      const updated = await updateProfile(profile.id, {
        notification_preferences: {
          ...preferences,
          push: { ...pushPrefs, [key]: checked },
        },
      })
      updateStore(updated)
      toast.success('Notification preference saved')
    } catch {
      toast.error('Could not save this preference')
    } finally {
      setSaving(null)
    }
  }

  onEnabled.current = () => {
    toast.success('Notifications are set up on this device')
    if (!allowed) void savePush('enabled', true)
  }

  // Each action does its own thing (failures stay in the panel, see deviceView). In particular,
  // "Check again" only reads the permission: it never restarts the permission request.
  const act = (action: DeviceAction) => {
    if (action === 'recheck') void push.recheck()
    else if (action === 'ask_again') void push.askAgain()
    else void push.turnOn() // enable / retry
  }
  const stepsVisible = view.guide !== null && (view.guideOpen || showSteps)

  const sendTest = async () => {
    const error = await push.sendTest()
    if (error) toast.error(error)
    else
      toast.success(
        'Test sent. Follow its progress under "Check this device" below.',
      )
  }

  return (
    <section
      aria-labelledby="push-settings-title"
      className="border-t border-[var(--border)]"
    >
      <div className="space-y-2 px-5 pb-3 pt-5">
        <h3
          id="push-settings-title"
          className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]"
        >
          <BellRing
            className="h-4 w-4 text-[var(--accent)]"
            aria-hidden="true"
          />
          Push notifications
        </h3>
        <p className="text-xs leading-5 text-[var(--text-3)]">
          Get alerts on your phone or computer when Food4Love is closed. They
          never show message text, names or addresses, only that something new
          is waiting. Delivery timing and sound depend on your device.
        </p>
      </div>

      {/* this device: one plain-language state at a time (see activationView.ts) */}
      <div
        ref={panelRef}
        className="scroll-mb-40 px-5 pb-4"
        aria-live="polite"
        data-state={view.state}
      >
        {view.state === 'checking' ? (
          <p className="text-xs text-[var(--text-3)]" role="status">
            {view.title}
          </p>
        ) : (
          <div
            className={
              view.state === 'blocked' || view.state === 'failed'
                ? 'space-y-3 rounded-xl border border-[var(--warning,#d97706)] bg-[var(--bg-2)] p-4'
                : view.state === 'enabled'
                  ? 'space-y-3'
                  : 'space-y-3 rounded-xl bg-[var(--bg-2)] p-4'
            }
            role={
              view.state === 'failed' || view.state === 'blocked'
                ? 'alert'
                : 'status'
            }
          >
            <div className="flex items-start gap-2">
              {view.state === 'waiting' || view.state === 'setting_up' ? (
                <Loader2
                  className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[var(--accent)]"
                  aria-hidden="true"
                />
              ) : view.state === 'enabled' ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                  aria-hidden="true"
                />
              ) : view.state === 'blocked' || view.state === 'failed' ? (
                <BellOff
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning,#d97706)]"
                  aria-hidden="true"
                />
              ) : (
                <BellRing
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--text-1)]">
                  {view.title}
                </p>
                {view.body && (
                  <p className="mt-1 text-xs leading-5 text-[var(--text-2)]">
                    {view.body}
                  </p>
                )}
              </div>
            </div>

            {view.guide && !stepsVisible && (
              <button
                type="button"
                onClick={() => setShowSteps(true)}
                aria-expanded={false}
                className="text-sm font-semibold text-[var(--accent)] underline-offset-2 hover:underline"
              >
                How do I allow them?
              </button>
            )}
            {view.guide && stepsVisible && (
              <ol className="ml-6 list-decimal space-y-1.5 text-sm leading-5 text-[var(--text-1)]">
                {view.guide.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}

            {(view.action || view.secondary) && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                {view.action && (
                  <button
                    type="button"
                    onClick={() => view.action && act(view.action)}
                    disabled={push.busy}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-60 sm:w-auto"
                  >
                    {view.action === 'recheck' ? (
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <BellRing className="h-4 w-4" aria-hidden="true" />
                    )}
                    {view.actionLabel}
                  </button>
                )}
                {view.secondary && (
                  <button
                    type="button"
                    onClick={() => view.secondary && act(view.secondary.action)}
                    disabled={push.busy}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-60 sm:w-auto"
                  >
                    {view.secondary.label}
                  </button>
                )}
              </div>
            )}

            {view.state === 'enabled' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void sendTest()}
                  disabled={push.busy}
                  className="rounded-lg px-2.5 py-2 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                >
                  Send a test
                </button>
                <button
                  type="button"
                  onClick={() => void push.turnOff()}
                  disabled={push.busy}
                  className="rounded-lg px-2.5 py-2 text-xs font-semibold text-[var(--text-2)] hover:bg-[var(--bg-2)] disabled:opacity-50"
                >
                  Turn off on this device
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* account-wide choices */}
      <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text-1)]">
              Allow push on all my devices
            </p>
            <p className="mt-1 text-xs text-[var(--text-3)]">
              Off pauses every push, including security alerts. Your in-app
              notifications are not affected.
            </p>
          </div>
          <Switch.Root
            checked={allowed}
            onCheckedChange={(checked) => void savePush('enabled', checked)}
            disabled={saving !== null}
            aria-label="Allow push on all my devices"
            className={switchClass}
          >
            <Switch.Thumb className={thumbClass} />
          </Switch.Root>
        </div>
        {categoryOptions.map(({ key, title, description }) => (
          <div
            key={key}
            className="flex items-center justify-between gap-4 px-5 py-4"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--text-1)]">
                {title}
              </p>
              <p className="mt-1 text-xs text-[var(--text-3)]">{description}</p>
            </div>
            <Switch.Root
              checked={allowed && pushPrefs[key] !== false}
              onCheckedChange={(checked) => void savePush(key, checked)}
              disabled={saving !== null || !allowed}
              aria-label={`Push: ${title}`}
              className={switchClass}
            >
              <Switch.Thumb className={thumbClass} />
            </Switch.Root>
          </div>
        ))}
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text-1)]">Sound</p>
            <p className="mt-1 text-xs text-[var(--text-3)]">
              Ask your device to play its notification sound. iPhone and some
              browsers always use their own setting.
            </p>
          </div>
          <Switch.Root
            checked={allowed && pushPrefs.sound !== false}
            onCheckedChange={(checked) => void savePush('sound', checked)}
            disabled={saving !== null || !allowed}
            aria-label="Push: sound"
            className={switchClass}
          >
            <Switch.Thumb className={thumbClass} />
          </Switch.Root>
        </div>
        <p className="px-5 py-3 text-xs text-[var(--text-3)]">
          Security alerts about your account are always sent while push is
          allowed.
        </p>
      </div>

      <PushDiagnosticsPanel
        input={push.diagnostics}
        onRefresh={() => void push.refresh()}
      />

      {/* connected devices */}
      <div className="border-t border-[var(--border)] px-5 py-4">
        <p className="text-sm font-semibold text-[var(--text-1)]">
          Connected devices
        </p>
        {push.devicesLoading ? (
          <p className="mt-2 text-xs text-[var(--text-3)]" role="status">
            Loading devices…
          </p>
        ) : push.devices.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--text-3)]">
            No devices receive push notifications yet.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--border)]">
            {push.devices.map((device) => {
              const Icon =
                device.platform === 'android' || device.platform === 'ios'
                  ? Smartphone
                  : Laptop
              const here = device.id === push.thisDeviceId
              return (
                <li key={device.id} className="flex items-center gap-3 py-3">
                  <Icon
                    className="h-4 w-4 shrink-0 text-[var(--text-3)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-[var(--text-1)]">
                      {device.label ?? 'Device'}
                      {here && (
                        <span className="ml-2 text-xs font-semibold text-[var(--accent)]">
                          This device
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[var(--text-3)]">
                      {lastDelivered(device.last_success_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await push.removeDevice(device.id)
                      if (ok) toast.success('Device removed')
                      else toast.error('Could not remove this device')
                    }}
                    aria-label={`Remove ${device.label ?? 'device'}`}
                    className="rounded-lg p-2 text-[var(--text-3)] hover:bg-[var(--bg-2)] hover:text-[var(--text-1)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
