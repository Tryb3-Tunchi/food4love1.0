'use client'

// DEVELOPMENT ONLY (see page.tsx). Everything the operating system, the browser's permission store,
// the push service and the Food4Love server would do is SIMULATED here; the notification code under
// test is the real one. Nothing in this file is evidence of real-device behaviour.

import { useEffect, useState } from 'react'
import { PushNotificationSettings } from '@/components/notifications/PushNotificationSettings'
import { useAuthStore } from '@/stores/useAuthStore'
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime'
import SettingsPage from '@/app/(app)/settings/page'
import { BottomNav } from '@/components/layout/BottomNav'
import { AmbientBackground } from '@/components/ui/AmbientBackground'
import { HungerModeProvider } from '@/components/providers/HungerModeProviders'
import { FloatingSupportWidget } from '@/components/support/FloatingSupportWidget'
import type { Profile } from '@/types/db'

const SIM_USER = '00000000-0000-4000-8000-00000000f00d'
const DEVICES = {
  'samsung-app': {
    ua: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    platform: 'Linux armv81',
    touch: 5,
    standalone: true,
  },
  'samsung-internet-app': {
    ua: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
    platform: 'Linux armv81',
    touch: 5,
    standalone: true,
  },
  'iphone-app': {
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    touch: 5,
    standalone: true,
  },
  'iphone-safari': {
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    touch: 5,
    standalone: false,
  },
} as const
type DeviceName = keyof typeof DEVICES

// How the simulated browser answers the permission request
//   box:       a permission box appears; the "person" taps Allow or Block
//   hang:      no box and no answer (the Samsung report: app notifications off in Android)
//   instant:   answers "default" at once without a box (a browser that has blocked the request)
type PromptMode = 'box' | 'hang' | 'instant'
// What turning notifications on in the PHONE's settings does to what the page can read
//   follows:   the browser permission becomes "granted"
//   undecided: it stays "default", but a request can now show a box
//   blocked:   it stays "default" and requests keep being refused without a box
type SettingsEffect = 'follows' | 'undecided' | 'blocked'

interface Sim {
  device: DeviceName
  permission: NotificationPermission
  promptMode: PromptMode
  settingsEffect: SettingsEffect
  pendingBox: ((answer: NotificationPermission) => void) | null
  visible: boolean
  subscription: ReturnType<typeof makeSub> | null
  devices: Array<Record<string, unknown>>
  server: 'ok' | 'slow' | 'fail'
  log: string[]
  changed: () => void
  permissionListeners: Set<() => void>
}

function makeSub(key: ArrayBuffer | null, n: number) {
  const endpoint = `https://fcm.googleapis.com/fcm/send/simulated-${n}`
  return {
    endpoint,
    options: { applicationServerKey: key, userVisibleOnly: true },
    toJSON: () => ({
      endpoint,
      keys: { p256dh: `B${'A'.repeat(86)}`, auth: 'A'.repeat(22) },
    }),
    unsubscribe: async () => {
      if (window.__f4lSim) window.__f4lSim.subscription = null
      return true
    },
  }
}

declare global {
  interface Window {
    __f4lSim?: Sim
    __f4lSimApi?: ReturnType<typeof api>
  }
}

function install(): Sim {
  const params = new URLSearchParams(window.location.search)
  // dark "Hunger mode" is read by HungerModeProvider from this key
  try {
    window.localStorage.setItem(
      'f4l-hunger',
      String(params.get('theme') === 'dark'),
    )
  } catch {
    // ignore
  }
  const device = (params.get('device') as DeviceName) || 'samsung-app'
  const d = DEVICES[device] ?? DEVICES['samsung-app']
  const sim: Sim = {
    device,
    permission:
      (params.get('permission') as NotificationPermission) || 'default',
    promptMode: (params.get('prompt') as PromptMode) || 'hang',
    settingsEffect: (params.get('settings') as SettingsEffect) || 'follows',
    pendingBox: null,
    visible: true,
    subscription: null,
    devices: [],
    server: 'ok',
    log: [],
    changed: () => undefined,
    permissionListeners: new Set(),
  }
  const note = (line: string) => {
    sim.log = [...sim.log, `${new Date().toISOString().slice(11, 19)} ${line}`]
    sim.changed()
  }
  // device identity
  const nav = navigator as Navigator & { standalone?: boolean }
  Object.defineProperty(nav, 'userAgent', {
    get: () => d.ua,
    configurable: true,
  })
  Object.defineProperty(nav, 'platform', {
    get: () => d.platform,
    configurable: true,
  })
  Object.defineProperty(nav, 'maxTouchPoints', {
    get: () => d.touch,
    configurable: true,
  })
  Object.defineProperty(nav, 'standalone', {
    get: () => d.standalone,
    configurable: true,
  })
  const realMatch = window.matchMedia.bind(window)
  window.matchMedia = (q: string) =>
    q.includes('display-mode: standalone')
      ? ({
          matches: d.standalone,
          media: q,
          addEventListener() {},
          removeEventListener() {},
        } as unknown as MediaQueryList)
      : realMatch(q)
  // visibility (leaving for the phone's settings and coming back)
  Object.defineProperty(document, 'visibilityState', {
    get: () => (sim.visible ? 'visible' : 'hidden'),
    configurable: true,
  })
  // the browser's notification permission
  class FakeNotification {
    static get permission() {
      return sim.permission
    }
    static requestPermission(): Promise<NotificationPermission> {
      note(`page asked for permission (browser: ${sim.promptMode})`)
      if (sim.promptMode === 'instant') return Promise.resolve('default')
      if (sim.promptMode === 'hang') return new Promise(() => undefined)
      return new Promise((resolve) => {
        sim.pendingBox = (answer) => {
          sim.pendingBox = null
          sim.permission = answer
          note(`person tapped ${answer === 'granted' ? 'Allow' : 'Block'}`)
          resolve(answer)
        }
        sim.changed()
      })
    }
  }
  Object.defineProperty(window, 'Notification', {
    value: FakeNotification,
    configurable: true,
    writable: true,
  })
  const status = {
    get state() {
      return sim.permission === 'default' ? 'prompt' : sim.permission
    },
    onchange: null,
    addEventListener: (_: string, fn: () => void) =>
      sim.permissionListeners.add(fn),
    removeEventListener: (_: string, fn: () => void) =>
      sim.permissionListeners.delete(fn),
  }
  Object.defineProperty(nav, 'permissions', {
    value: { query: async () => status },
    configurable: true,
  })
  // the service worker and the push service
  let made = 0
  const reg = {
    scope: '/',
    active: { state: 'activated' },
    waiting: null,
    installing: null,
    update: async () => undefined,
    addEventListener() {},
    removeEventListener() {},
    pushManager: {
      getSubscription: async () => sim.subscription,
      permissionState: async () =>
        sim.permission === 'default' ? 'prompt' : sim.permission,
      subscribe: async (options: { applicationServerKey: BufferSource }) => {
        if (sim.permission !== 'granted')
          throw new DOMException(
            'Registration failed - permission denied',
            'NotAllowedError',
          )
        const key = options.applicationServerKey
        const buffer =
          key instanceof ArrayBuffer
            ? key
            : ((key as Uint8Array).buffer.slice(0) as ArrayBuffer)
        sim.subscription = makeSub(buffer, ++made)
        note('browser created a push subscription')
        return sim.subscription
      },
    },
  }
  Object.defineProperty(nav, 'serviceWorker', {
    value: {
      controller: null,
      ready: Promise.resolve(reg),
      getRegistration: async () => reg,
      getRegistrations: async () => [reg],
      register: async () => reg,
      addEventListener() {},
      removeEventListener() {},
    },
    configurable: true,
  })
  // the Food4Love server (device routes only)
  const realFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.pathname
          : input.url
    const path = url.replace(window.location.origin, '').split('?')[0]
    const method = (init.method ?? 'GET').toUpperCase()
    if (path === '/api/push/subscriptions' && method === 'GET')
      return Response.json({
        devices: sim.devices,
        enrolled: true,
        server: { publicKeyConfigured: true },
      })
    if (path === '/api/push/subscriptions' && method === 'POST') {
      const body = JSON.parse(String(init.body)) as {
        expectedUserId?: string
        subscription: { endpoint: string }
      }
      if (sim.server === 'slow') await new Promise((r) => setTimeout(r, 4000))
      if (sim.server === 'fail') {
        note('server refused the device (500)')
        return Response.json({ error: 'failed' }, { status: 500 })
      }
      if (body.expectedUserId !== SIM_USER)
        return Response.json({ code: 'account_changed' }, { status: 409 })
      const existing = sim.devices.find(
        (x) => x.endpoint === body.subscription.endpoint,
      )
      const id =
        (existing?.id as string) ??
        `0000000${sim.devices.length + 1}-0000-4000-8000-000000000000`
      if (!existing)
        sim.devices = [
          ...sim.devices,
          {
            id,
            endpoint: body.subscription.endpoint,
            label: 'Samsung Galaxy',
            platform: d.platform === 'iPhone' ? 'ios' : 'android',
            installed: true,
            created_at: new Date().toISOString(),
            last_success_at: null,
            latest_delivery: null,
          },
        ]
      note('server confirmed this device')
      return Response.json({ id })
    }
    if (path.startsWith('/api/push/subscriptions/') && method === 'DELETE') {
      sim.devices = sim.devices.filter((x) => !path.endsWith(String(x.id)))
      return Response.json({ ok: true })
    }
    if (path === '/api/push/test') return Response.json({ ok: true })
    return realFetch(input, init)
  }
  // the signed-in member (a simulated account; the auth provider would otherwise clear it)
  const profile = {
    id: SIM_USER,
    full_name: 'Simulated member',
    role: 'customer',
    notification_preferences: {},
  } as unknown as Profile
  useAuthStore.getState().setProfile(profile)
  useAuthStore.subscribe((s) => {
    if (s.profile?.id !== SIM_USER) useAuthStore.getState().setProfile(profile)
  })
  window.__f4lSim = sim
  window.__f4lSimApi = api(sim, note)
  return sim
}

function api(sim: Sim, note: (line: string) => void) {
  const fire = () => {
    document.dispatchEvent(new Event('visibilitychange'))
    // a real return fires these together: the panel must not start two attempts
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('pageshow'))
  }
  return {
    leave: () => {
      sim.visible = false
      document.dispatchEvent(new Event('visibilitychange'))
      note('left Food4Love (phone settings)')
    },
    turnOnInPhoneSettings: () => {
      note(
        `turned notifications on in the phone's settings (${sim.settingsEffect})`,
      )
      if (sim.settingsEffect === 'follows') sim.permission = 'granted'
      else if (sim.settingsEffect === 'undecided') sim.promptMode = 'box'
      else sim.promptMode = 'instant'
    },
    allowInBrowserSettings: () => {
      sim.permission = 'granted'
      note("allowed Food4Love in the browser's site settings")
    },
    comeBack: () => {
      sim.visible = true
      note('came back to Food4Love')
      fire()
    },
    tapAllow: () => sim.pendingBox?.('granted'),
    tapBlock: () => sim.pendingBox?.('denied'),
    server: (mode: Sim['server']) => {
      sim.server = mode
      note(`server: ${mode}`)
    },
    clearDevices: () => {
      sim.devices = []
      sim.subscription = null
      note('server and browser forgot this device')
    },
  }
}

const sim: Sim | null = typeof window === 'undefined' ? null : install()

function SystemBox() {
  if (!sim?.pendingBox) return null
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/40 p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
          Simulated system box
        </p>
        <p className="mt-2 text-base font-semibold text-gray-900">
          Allow Food4Love to send you notifications?
        </p>
        <div className="mt-4 grid gap-2">
          <button
            type="button"
            className="rounded-full bg-[#4b8b57] py-2.5 font-semibold text-white"
            onClick={() => window.__f4lSimApi?.tapAllow()}
          >
            Allow
          </button>
          <button
            type="button"
            className="rounded-full py-2.5 font-semibold text-gray-700"
            onClick={() => window.__f4lSimApi?.tapBlock()}
          >
            Don&apos;t allow
          </button>
        </div>
      </div>
    </div>
  )
}

// ?layout=app: the REAL Settings page with the real bottom navigation and the real floating
// Chef Chi button, as the installed app shows them (the route is reported as /settings so Chef Chi
// appears exactly as it does there). ?theme=dark: the app's dark "Hunger mode".
function FullApp() {
  return (
    <PathnameContext.Provider value="/settings">
      <HungerModeProvider>
        <AmbientBackground>
          <SettingsPage />
          <BottomNav />
        </AmbientBackground>
      </HungerModeProvider>
      <FloatingSupportWidget />
      <div className="pointer-events-none fixed left-2 top-2 z-[80] rounded-full bg-[#111827]/90 px-2.5 py-1 text-[10px] font-bold tracking-wide text-white">
        SIMULATION
      </div>
      <SystemBox />
    </PathnameContext.Provider>
  )
}

export function PushJourneySimulator() {
  const [, setTick] = useState(0)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!sim) return
    sim.changed = () => setTick((n) => n + 1)
    setReady(true)
  }, [])
  if (!ready || !sim) return null
  const params = new URLSearchParams(window.location.search)
  if (params.get('layout') === 'app') return <FullApp />
  const showLog = params.get('log') === '1'
  return (
    <main className="mx-auto min-h-screen max-w-md bg-[var(--bg-1,var(--bg))] pb-24">
      <div className="sticky top-0 z-20 bg-[#111827] px-4 py-1.5 text-center text-[11px] font-semibold tracking-wide text-white">
        SIMULATION · phone, permission &amp; server simulated
      </div>
      <header className="px-5 pb-1 pt-5">
        <h1 className="text-2xl font-bold text-[var(--text-1)]">Settings</h1>
        <p className="text-sm text-[var(--text-3)]">Notifications</p>
      </header>
      <div className="mx-3 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-1,var(--surface,white))]">
        <PushNotificationSettings />
      </div>
      <SystemBox />
      {showLog && (
        <pre className="mx-3 mt-3 whitespace-pre-wrap rounded-xl bg-gray-900 p-3 text-[10px] leading-4 text-gray-100">
          {sim.log.join('\n') || 'simulation log'}
        </pre>
      )}
    </main>
  )
}
