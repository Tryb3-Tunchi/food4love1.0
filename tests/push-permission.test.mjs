// Run with: npm test
// The notification-permission step of "Turn on notifications": unresolved requests, already
// granted / denied permission, and browsers that answer without showing a prompt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  ACTIVATION_TIMEOUTS,
  ALLOW_IN_SETTINGS,
  activationMessage,
  runActivation,
} from '../src/lib/push/activation.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const T = {
  permission: 2_500,
  permission_hint: 150,
  service_worker: 200,
  subscription: 200,
  server: 200,
  after_permission: 1_000,
}
const never = () => new Promise(() => {})
const later = (ms, value) => new Promise((r) => setTimeout(() => r(value), ms))

function fakes(overrides = {}) {
  const state = { permission: 'default', prompts: 0, stages: [], stored: [] }
  const deps = {
    keyStatus: () => 'ok',
    permissionState: () => state.permission,
    requestPermission: async () => {
      state.prompts++
      state.permission = 'granted'
      return 'granted'
    },
    activeRegistration: async () => ({}),
    getSubscription: async () => null,
    keyMatches: () => true,
    unsubscribe: async () => {},
    subscribe: async () => ({ endpoint: 'e' }),
    register: async () => 'device-1',
    beforeSubscribe: () => {},
    isCurrentAccount: () => true,
    onRegistered: (id) => state.stored.push(id),
    onLateSuccess: () => {},
    onStage: (s) => state.stages.push(s),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    ...overrides,
  }
  return { deps, state }
}

test('the permission request is made synchronously from the tap (no await before it)', () => {
  const { deps, state } = fakes()
  void runActivation(deps, T) // not awaited: nothing may run in between
  assert.equal(
    state.prompts,
    1,
    'requestPermission ran in the same tick as the tap',
  )
})

test('already granted: no prompt, straight to setting up', async () => {
  const { deps, state } = fakes()
  state.permission = 'granted'
  const r = await runActivation(deps, T)
  assert.equal(r.ok, true)
  assert.equal(state.prompts, 0)
  assert.deepEqual(state.stages, ['setting_up'])
})

test('already denied: no prompt, explains how to allow', async () => {
  const { deps, state } = fakes()
  state.permission = 'denied'
  const r = await runActivation(deps, T)
  assert.equal(r.reason, 'denied')
  assert.equal(state.prompts, 0)
})

test('the person taps Allow: activation continues', async () => {
  const { deps, state } = fakes({
    requestPermission: () => {
      state.prompts++
      return later(300).then(() => (state.permission = 'granted'))
    },
  })
  const r = await runActivation(deps, T)
  assert.equal(r.ok, true)
  assert.deepEqual(state.stages.slice(-1), ['setting_up'])
})

test('the person taps Block: denied', async () => {
  const { deps, state } = fakes({
    requestPermission: () =>
      later(300).then(() => (state.permission = 'denied')),
  })
  assert.equal((await runActivation(deps, T)).reason, 'denied')
})

test('unresolved request, allowed in phone settings instead: picked up without the promise', async () => {
  const { deps, state } = fakes({ requestPermission: never })
  setTimeout(() => (state.permission = 'granted'), 400) // person flips the setting
  const started = Date.now()
  const r = await runActivation(deps, T)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.ok(Date.now() - started < 2_000, 'noticed by the permission watch')
  assert.deepEqual(state.stored, ['device-1'])
})

test('unresolved request, blocked in settings instead: denied', async () => {
  const { deps, state } = fakes({ requestPermission: never })
  setTimeout(() => (state.permission = 'denied'), 400)
  assert.equal((await runActivation(deps, T)).reason, 'denied')
})

test('unresolved request and nothing changes: guidance shown early, then a bounded timeout', async () => {
  const { deps, state } = fakes({ requestPermission: never })
  const started = Date.now()
  const r = await runActivation(deps, T)
  assert.deepEqual([r.reason, r.stage], ['timeout', 'permission'])
  assert.ok(Date.now() - started < T.permission + 500)
  assert.deepEqual(
    state.stages,
    ['permission', 'permission_slow'],
    'hint before the timeout',
  )
  assert.match(activationMessage(r), /phone settings/)
  assert.deepEqual(state.stored, [])
})

test('a browser that answers at once without a prompt is told apart from a person dismissing it', async () => {
  const instant = fakes({ requestPermission: async () => 'default' })
  const r = await runActivation(instant.deps, T)
  assert.equal(r.reason, 'no_prompt')
  assert.ok(activationMessage(r).includes(ALLOW_IN_SETTINGS))
  assert.deepEqual(
    instant.state.stages,
    ['permission'],
    'no hint needed: it ended at once',
  )

  const person = fakes({ requestPermission: () => later(1_000, 'default') })
  assert.equal((await runActivation(person.deps, T)).reason, 'dismissed')
})

test('a very old Safari (no Promise returned) is handled by watching the real permission', async () => {
  // client.ts turns a non-Promise return into a never-settling promise; the watch decides
  const { deps, state } = fakes({
    requestPermission: () => {
      setTimeout(() => (state.permission = 'granted'), 300)
      return never()
    },
  })
  assert.equal((await runActivation(deps, T)).ok, true)
})

test('defaults: 4 s to the hint, 15 s at most for the permission answer (resume covers a later answer)', () => {
  assert.equal(ACTIVATION_TIMEOUTS.permission_hint, 4_000)
  assert.equal(ACTIVATION_TIMEOUTS.permission, 15_000)
})

test('client uses the Promise API, not the deprecated callback; UI shows the hint', () => {
  const client = readFileSync(join(root, 'src/lib/push/client.ts'), 'utf8')
  assert.match(client, /Notification\.requestPermission\(\) as/)
  assert.doesNotMatch(client, /requestPermission\(resolve\)/)
  const ui = readFileSync(
    join(root, 'src/components/notifications/PushNotificationSettings.tsx'),
    'utf8',
  )
  // the slow-permission hint now comes from deviceView (push-activation-view.test.mjs)
  assert.match(ui, /busyStage: push\.busyStage/)
  const panel = readFileSync(
    join(root, 'src/components/notifications/PushDevicePanel.tsx'),
    'utf8',
  )
  assert.match(panel, /view\.guide\.map/)
})

test('the reported defect: "Check again" is wired to recheck, which never requests permission', () => {
  const ui = readFileSync(
    join(root, 'src/components/notifications/PushNotificationSettings.tsx'),
    'utf8',
  )
  assert.doesNotMatch(
    ui,
    /onClick=\{turnOn\}/,
    'no single handler for every action',
  )
  assert.match(ui, /action === 'recheck'\) void push\.recheck\(\)/)
  assert.match(ui, /action === 'ask_again'\) void push\.askAgain\(\)/)
  const hook = readFileSync(
    join(root, 'src/hooks/usePushNotifications.ts'),
    'utf8',
  )
  const recheck = hook.slice(
    hook.indexOf('const recheck = async'),
    hook.indexOf('const retry = async'),
  )
  assert.match(recheck, /recheckPermission\(userId, setBusyStage\)/)
  assert.doesNotMatch(recheck, /turnOn|requestPermission/)
  // Try again can never turn into a permission request: without "granted" it only re-checks
  assert.match(ui, /action === 'retry'\) void push\.retry\(\)/)
  const retry = hook.slice(
    hook.indexOf('const retry = async'),
    hook.indexOf('const askAgain = async'),
  )
  assert.match(
    retry,
    /Notification\.permission === 'granted'\s*\)?\s*await turnOn\(\)\s*else await recheck\(\)/,
  )
  const client = readFileSync(join(root, 'src/lib/push/client.ts'), 'utf8')
  const body = client.slice(
    client.indexOf('export async function recheckPermission'),
  )
  const fn = body.slice(0, body.indexOf('\n}\n'))
  assert.doesNotMatch(
    fn,
    /requestPermission/,
    'reads Notification.permission only',
  )
})

test('the journey simulator is development-only (404 in production builds)', () => {
  const page = readFileSync(
    join(root, 'src/app/dev/push-journey/page.tsx'),
    'utf8',
  )
  assert.match(
    page,
    /if \(process\.env\.NODE_ENV === 'production'\) notFound\(\)/,
  )
  const sim = readFileSync(
    join(root, 'src/app/dev/push-journey/PushJourneySimulator.tsx'),
    'utf8',
  )
  assert.match(sim, /SIMULATION/, 'every screen is labelled as a simulation')
})

test('"No box appeared?" is wired to stop waiting, never to a new request', () => {
  const ui = readFileSync(
    join(root, 'src/components/notifications/PushNotificationSettings.tsx'),
    'utf8',
  )
  assert.match(ui, /action === 'stop_waiting'\) push\.stopWaiting\(\)/)
  const client = readFileSync(join(root, 'src/lib/push/client.ts'), 'utf8')
  const fn = client.slice(
    client.indexOf('export function stopWaitingForPermission'),
  )
  assert.doesNotMatch(
    fn.slice(0, fn.indexOf('\n}\n')),
    /requestPermission|enablePush/,
  )
})

test('the success state is compact; help opens and closes', () => {
  const panel = readFileSync(
    join(root, 'src/components/notifications/PushDevicePanel.tsx'),
    'utf8',
  )
  assert.match(panel, /aria-expanded=\{showSteps\}/)
  assert.match(panel, /showSteps \? 'Hide steps' : view\.guideLabel/)
  assert.match(panel, /if \(view\.state === 'enabled'\)\s*return/)
  // the page only scrolls when the panel is actually hidden behind the bottom area
  assert.match(
    panel,
    /rect\.top < 0 \|\| rect\.bottom > window\.innerHeight - CLEAR_BOTTOM\)\s*el\.scrollIntoView/,
  )
  // opening the steps keeps them above the bottom navigation
  assert.match(
    panel,
    /requestAnimationFrame\(\(\) => keepVisible\(panelRef\.current\)\)/,
  )
})

test('browser-setting steps name the site the person is actually on (no hard-coded domain)', () => {
  const ui = readFileSync(
    join(root, 'src/components/notifications/PushNotificationSettings.tsx'),
    'utf8',
  )
  assert.match(ui, /site:[\s\S]{0,80}window\.location\.host/)
  const view = readFileSync(
    join(root, 'src/lib/push/activationView.ts'),
    'utf8',
  )
  assert.doesNotMatch(view, /food4love\.app|localhost/)
})
