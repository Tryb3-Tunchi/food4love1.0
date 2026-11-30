'use client'

import * as Switch from '@radix-ui/react-switch'
import { useRef, useState } from 'react'
import {
  type DeviceAction,
  browserFamily,
  deviceKind,
  deviceView,
} from '@/lib/push/activationView'
import { readEnvironment } from '@/lib/push/client'
import { platformFromUserAgent } from '@/lib/push/support'
import toast from 'react-hot-toast'
import { BellRing, Laptop, Smartphone, Trash2 } from 'lucide-react'
import { updateProfile } from '@/services/profiles'
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/services/notifications'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePushNotifications } from '@/hooks/usePushNotifications'
import { PushDiagnosticsPanel } from '@/components/notifications/PushDiagnosticsPanel'
import { PushDevicePanel } from '@/components/notifications/PushDevicePanel'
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
  const env = typeof window === 'undefined' ? null : readEnvironment()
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
    permissionFailures: push.permissionFailures,
    shownHere: push.shownHere,
    device: env
      ? deviceKind(platformFromUserAgent(env), env.standalone)
      : 'computer',
    browser: env ? browserFamily(env.userAgent) : 'other',
    site: typeof window === 'undefined' ? 'Food4Love' : window.location.host,
  })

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
    toast.success('Enabled on this device')
    if (!allowed) void savePush('enabled', true)
  }

  // Each action does its own thing (failures stay in the panel, see deviceView):
  //   recheck   -> reads the permission only, never asks
  //   ask_again -> a fresh permission request from this tap
  //   retry     -> setup again; never a permission request (re-checks if permission is gone)
  //   enable    -> the first request
  const act = (action: DeviceAction) => {
    if (action === 'recheck') void push.recheck()
    else if (action === 'ask_again') void push.askAgain()
    else if (action === 'retry') void push.retry()
    else if (action === 'stop_waiting') push.stopWaiting()
    else void push.turnOn()
  }

  const sendTest = async () => {
    const error = await push.sendTest()
    if (error) toast.error(error)
    else toast.success('Test sent. It should appear within a minute.')
  }

  const copyReport = async () => {
    try {
      const text = await push.deviceReport(view.state)
      await navigator.clipboard.writeText(text)
      toast.success('Device report copied')
    } catch {
      toast.error('Could not copy the report')
    }
  }

  return (
    <section
      aria-labelledby="push-settings-title"
      className="border-t border-[var(--border)]"
    >
      <div className="px-5 pb-3 pt-5">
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
      </div>

      <PushDevicePanel
        view={view}
        busy={push.busy}
        onAction={act}
        onSendTest={() => void sendTest()}
        onTurnOff={() => void push.turnOff()}
        onShowSteps={push.noteOptIn}
      />
      <p className="px-5 pb-4 text-xs leading-5 text-[var(--text-3)]">
        Alerts never show message text, names or addresses, only that something
        new is waiting.
      </p>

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
        onCopyReport={() => void copyReport()}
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
