// Run with: npm test
// The notification panel's plain-language states across the whole journey (SIMULATED: pure view
// logic fed with the states the browser would report; no real phone or operating system involved).
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

register('./helpers/alias-hooks.mjs', import.meta.url)
const { allowGuide, deviceKind, deviceView } =
  await import('../src/lib/push/activationView.ts')

const base = {
  support: 'supported',
  enrolledKnown: true,
  enrolled: true,
  onHere: false,
  serverConfirmed: false,
  busy: false,
  busyStage: null,
  permission: 'default',
  lastFailure: null,
  recheck: null,
  shownHere: false,
  mayAskAgain: true,
  device: 'android_app',
}
const view = (over) => deviceView({ ...base, ...over })
const TECH =
  /service.?worker|vapid|subscription|push ?manager|endpoint|\bapi\b|http|\b40[0-9]\b|\b50[0-9]\b/i

test('first visit: Stay updated, one Enable action, no steps', () => {
  const v = view({})
  assert.equal(v.state, 'off')
  assert.equal(v.title, 'Stay updated')
  assert.equal(v.action, 'enable')
  assert.equal(v.actionLabel, 'Enable notifications')
  assert.equal(v.secondary, null)
  assert.equal(v.guide, null)
})

test('after the tap: never claims the phone is asking; guidance once it takes long', () => {
  const w = view({ busy: true, busyStage: 'permission' })
  assert.equal(w.state, 'waiting')
  assert.doesNotMatch(`${w.title} ${w.body}`, /your phone is asking/i)
  assert.equal(w.action, null, 'no second button while the request is open')
  const slow = view({ busy: true, busyStage: 'permission_slow' })
  assert.equal(slow.state, 'waiting')
  assert.deepEqual(slow.guide, allowGuide('android_app'))
  assert.equal(slow.important, true)
})

test('enabled only when the SERVER lists this device, and registration is not called delivery', () => {
  assert.equal(
    view({ permission: 'granted' }).state,
    'off',
    'granted alone is not success',
  )
  assert.equal(
    view({ onHere: true, serverConfirmed: null }).state,
    'checking',
    'local id alone: still checking with the server',
  )
  const gone = view({ onHere: true, serverConfirmed: false })
  assert.equal(gone.state, 'off', 'an old local id the server no longer has')
  assert.equal(gone.title, 'Reconnect notifications')
  const on = view({
    onHere: true,
    serverConfirmed: true,
    permission: 'granted',
  })
  assert.equal(on.state, 'enabled')
  assert.match(on.body, /Send a test/)
  assert.match(
    view({ onHere: true, serverConfirmed: true, shownHere: true }).body,
    /have appeared/,
  )
})

for (const [label, over] of [
  ['previously denied', { permission: 'denied' }],
  ['denied just now', { lastFailure: { ok: false, reason: 'denied' } }],
  ['prompt suppressed', { lastFailure: { ok: false, reason: 'no_prompt' } }],
  [
    'request never answered (blocked at app level)',
    { lastFailure: { ok: false, reason: 'timeout', stage: 'permission' } },
  ],
]) {
  test(`blocked (${label}): short text, Check again, steps one tap away`, () => {
    const v = view(over)
    assert.equal(v.state, 'blocked')
    assert.equal(v.title, 'Notifications need permission')
    assert.equal(v.action, 'recheck', 'never the Enable request again')
    assert.equal(v.actionLabel, 'Check again')
    assert.equal(v.secondary, null)
    assert.deepEqual(v.guide, allowGuide('android_app'))
    assert.equal(v.guideOpen, false, 'detailed steps are secondary')
    assert.equal(v.important, true)
  })
}

test('SAMSUNG REGRESSION (view): unanswered request -> blocked -> Check again with nothing changed', () => {
  // 1-3. tapped Enable, no box, the request never settles
  assert.equal(view({ busy: true, busyStage: 'permission' }).state, 'waiting')
  assert.equal(
    view({ busy: true, busyStage: 'permission_slow' }).state,
    'waiting',
  )
  // 4-5. bounded: it times out into the blocked state
  const timedOut = { ok: false, reason: 'timeout', stage: 'permission' }
  const blocked = view({ lastFailure: timedOut })
  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.action, 'recheck')
  // 6-8. back from settings without changing anything, taps Check again: permission still default
  const still = view({ lastFailure: timedOut, recheck: 'still_default' })
  assert.equal(still.state, 'blocked', 'stable: not waiting, not looping')
  assert.equal(still.title, 'Not allowed yet')
  assert.equal(still.action, 'recheck')
  assert.equal(still.guideOpen, true, 'now shows exactly what is still needed')
  assert.deepEqual(still.secondary, {
    action: 'ask_again',
    label: 'Ask me again',
  })
  // a fresh request is offered once per visit only
  assert.equal(
    view({
      lastFailure: timedOut,
      recheck: 'still_default',
      mayAskAgain: false,
    }).secondary,
    null,
  )
})

test('Check again while the setting is still OFF (denied): no fresh request is offered', () => {
  const v = view({ permission: 'denied', recheck: 'denied' })
  assert.equal(v.title, 'Still turned off')
  assert.equal(v.action, 'recheck')
  assert.equal(v.secondary, null, 'a denied permission cannot be asked again')
  assert.equal(v.guideOpen, true)
  assert.equal(
    view({ permission: 'denied', recheck: 'still_default' }).secondary,
    null,
  )
})

test('registration failed: visible explanation and Try again (not Check again)', () => {
  const v = view({
    lastFailure: { ok: false, reason: 'register_failed', status: 500 },
  })
  assert.equal(v.state, 'failed')
  assert.equal(v.action, 'retry')
  assert.equal(v.actionLabel, 'Try again')
  const t = view({
    lastFailure: { ok: false, reason: 'timeout', stage: 'server' },
  })
  assert.equal(t.state, 'failed')
})

test('device-specific steps: short, and never Android steps on an iPhone', () => {
  assert.match(
    allowGuide('android_app').join(' '),
    /App info[\s\S]*Notifications[\s\S]*Allow notifications/,
  )
  assert.match(allowGuide('android_browser').join(' '), /web address/)
  assert.match(
    allowGuide('iphone_app').join(' '),
    /Settings app, then Notifications, then Food4Love/,
  )
  assert.doesNotMatch(allowGuide('iphone_app').join(' '), /App info|Android/)
  assert.match(allowGuide('computer').join(' '), /web address/)
  for (const k of [
    'android_app',
    'android_browser',
    'iphone_app',
    'computer',
  ]) {
    assert.ok(allowGuide(k).length <= 3, `${k}: at most 3 steps`)
    assert.match(allowGuide(k).at(-1), /finishes setting up by itself/)
  }
  assert.match(
    view({ permission: 'denied', device: 'iphone_app' }).body,
    /iPhone Settings/,
  )
  assert.equal(deviceKind('android', true), 'android_app')
  assert.equal(deviceKind('android', false), 'android_browser')
  assert.equal(deviceKind('ios', true), 'iphone_app')
  assert.equal(deviceKind('windows', false), 'computer')
})

test('iPhone in Safari: add to Home Screen first (no Enable button)', () => {
  const v = view({ support: 'needs-install-ios', device: 'iphone_app' })
  assert.equal(v.state, 'install_first')
  assert.equal(v.action, null)
  assert.match(v.guide.join(' '), /Add to Home Screen/)
  assert.match(
    view({ support: 'ios-too-old', device: 'iphone_app' }).body,
    /16\.4/,
  )
})

test('unsupported browser / not offered yet: no misleading button', () => {
  assert.equal(view({ support: 'unsupported' }).action, null)
  assert.equal(view({ enrolled: false }).state, 'unavailable')
})

test('no technical terms anywhere in what people read', () => {
  const failures = [
    'denied',
    'no_prompt',
    'dismissed',
    'register_failed',
    'service_unavailable',
    'enrollment_unavailable',
    'account_changed',
    'failed',
  ].map((reason) => ({ ok: false, reason }))
  failures.push({ ok: false, reason: 'timeout', stage: 'server' })
  const states = [
    {},
    { busy: true, busyStage: 'permission' },
    { busy: true, busyStage: 'permission_slow' },
    { busy: true, busyStage: 'setting_up' },
    { onHere: true, serverConfirmed: true },
    { onHere: true, serverConfirmed: false },
    { permission: 'denied' },
    { recheck: 'still_default' },
    { permission: 'denied', recheck: 'denied' },
    { support: 'needs-install-ios' },
    { support: 'unsupported' },
    ...failures.map((lastFailure) => ({ lastFailure })),
  ]
  for (const device of [
    'android_app',
    'android_browser',
    'iphone_app',
    'computer',
  ])
    for (const over of states) {
      const v = view({ ...over, device })
      const text = [
        v.title,
        v.body,
        v.actionLabel ?? '',
        v.secondary?.label ?? '',
        ...(v.guide ?? []),
      ].join(' ')
      assert.doesNotMatch(
        text,
        TECH,
        `${device} ${JSON.stringify(over)}: ${text}`,
      )
    }
})
