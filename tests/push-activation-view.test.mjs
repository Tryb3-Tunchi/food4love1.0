// Run with: npm test
// The notification panel's plain-language states across the whole journey (simulated).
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
  busy: false,
  busyStage: null,
  permission: 'default',
  lastFailure: null,
  device: 'android_app',
}
const view = (over) => deviceView({ ...base, ...over })
const TECH =
  /service.?worker|vapid|subscription|push ?manager|endpoint|api|http|\b40[0-9]\b|\b50[0-9]\b/i

test('first visit: off, with one clear Enable action', () => {
  const v = view({})
  assert.equal(v.state, 'off')
  assert.equal(v.action, 'enable')
  assert.equal(v.actionLabel, 'Enable notifications')
  assert.match(v.body, /messages, matches and bookings/)
})

test('after the tap: waiting, then guidance if no question appears', () => {
  const w = view({ busy: true, busyStage: 'permission' })
  assert.equal(w.state, 'waiting')
  assert.match(w.body, /Choose Allow/)
  assert.equal(w.action, null, 'no second button while the question is open')
  const slow = view({ busy: true, busyStage: 'permission_slow' })
  assert.equal(slow.state, 'waiting')
  assert.ok(slow.guide.length >= 4)
  assert.equal(slow.important, true)
})

test('permission granted: brief progress, then enabled only once the device is registered', () => {
  assert.equal(
    view({ busy: true, busyStage: 'setting_up' }).state,
    'setting_up',
  )
  assert.equal(
    view({ permission: 'granted' }).state,
    'off',
    'granted alone is not success',
  )
  const on = view({ onHere: true, permission: 'granted' })
  assert.equal(on.state, 'enabled')
})

for (const [label, over] of [
  ['previously denied', { permission: 'denied' }],
  ['denied just now', { lastFailure: { ok: false, reason: 'denied' } }],
  ['prompt suppressed', { lastFailure: { ok: false, reason: 'no_prompt' } }],
  [
    'question never answered (blocked at app level)',
    { lastFailure: { ok: false, reason: 'timeout', stage: 'permission' } },
  ],
]) {
  test(`blocked (${label}): stays on screen with device steps and a re-check button`, () => {
    const v = view(over)
    assert.equal(v.state, 'blocked')
    assert.equal(v.title, 'Notifications are turned off')
    assert.match(v.body, /messages, matches and bookings/)
    assert.equal(v.action, 'recheck')
    assert.deepEqual(v.guide, allowGuide('android_app'))
    assert.equal(v.important, true)
  })
}

test('registration failed: visible explanation and Try again', () => {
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

test('device-specific steps: Android app, Android browser, iPhone, computer', () => {
  assert.match(
    allowGuide('android_app').join(' '),
    /App info[\s\S]*Notifications[\s\S]*Allow notifications/,
  )
  assert.match(allowGuide('android_browser').join(' '), /web address/)
  assert.match(
    allowGuide('iphone_app').join(' '),
    /Settings app[\s\S]*Notifications, then Food4Love/,
  )
  assert.match(allowGuide('computer').join(' '), /web address/)
  for (const k of ['android_app', 'android_browser', 'iphone_app', 'computer'])
    assert.match(allowGuide(k).at(-1), /finishes setting up by itself/)
  assert.equal(deviceKind('android', true), 'android_app')
  assert.equal(deviceKind('android', false), 'android_browser')
  assert.equal(deviceKind('ios', true), 'iphone_app')
  assert.equal(deviceKind('windows', false), 'computer')
})

test('iPhone in Safari: add to Home Screen first', () => {
  const v = view({ support: 'needs-install-ios', device: 'iphone_app' })
  assert.equal(v.state, 'install_first')
  assert.match(v.guide.join(' '), /Add to Home Screen/)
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
    { onHere: true },
    { permission: 'denied' },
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
        ...(v.guide ?? []),
      ].join(' ')
      assert.doesNotMatch(
        text,
        TECH,
        `${device} ${JSON.stringify(over)}: ${text}`,
      )
    }
})
