// Run with: npm test
// The notification panel's plain-language states across the whole journey (SIMULATED: pure view
// logic fed with the states the browser would report; no real phone or operating system involved).
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

register('./helpers/alias-hooks.mjs', import.meta.url)
const { allowGuide, browserFamily, deviceKind, deviceView, siteGuide } =
  await import('../src/lib/push/activationView.ts')

const SITE = 'food4love.app'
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
  permissionFailures: 0,
  shownHere: false,
  device: 'android_app',
  browser: 'chrome',
  site: SITE,
}
const view = (over) => deviceView({ ...base, ...over })
const TECH =
  /service.?worker|vapid|subscription|push ?manager|endpoint|\bapi\b|http|\b40[0-9]\b|\b50[0-9]\b/i
const timedOut = { ok: false, reason: 'timeout', stage: 'permission' }
const noPrompt = { ok: false, reason: 'no_prompt' }

test('first visit: Stay updated, one Enable action, no steps', () => {
  const v = view({})
  assert.equal(v.state, 'off')
  assert.equal(v.title, 'Stay updated')
  assert.equal(v.action, 'enable')
  assert.equal(v.actionLabel, 'Enable notifications')
  assert.equal(v.guide, null)
})

test('after the tap: never claims the phone is asking; guidance once it takes long', () => {
  const w = view({ busy: true, busyStage: 'permission' })
  assert.equal(w.state, 'waiting')
  assert.doesNotMatch(`${w.title} ${w.body}`, /your phone is asking/i)
  assert.equal(w.action, null, 'no second button while the request is open')
  // an immediate way out, without shortening the wait for someone reading a real prompt
  assert.deepEqual(w.link, {
    action: 'stop_waiting',
    label: 'No box appeared?',
  })
  const slow = view({ busy: true, busyStage: 'permission_slow' })
  assert.equal(slow.state, 'waiting')
  assert.equal(slow.link.action, 'stop_waiting')
  assert.equal(slow.guide, null, 'no wall of steps while still waiting')
})

test('progressive disclosure: every set of steps starts collapsed behind one help link', () => {
  const states = [
    { permission: 'denied' },
    { lastFailure: timedOut, permissionFailures: 1 },
    { permission: 'denied', recheck: 'denied' },
    { lastFailure: noPrompt, permissionFailures: 2, recheck: 'still_default' },
    {
      permission: 'granted',
      lastFailure: { ok: false, reason: 'subscribe_refused' },
    },
    { support: 'needs-install-ios', device: 'iphone_app' },
  ]
  for (const device of ['android_app', 'android_browser', 'iphone_app'])
    for (const browser of ['chrome', 'samsung', 'safari'])
      for (const over of states) {
        const v = view({ device, browser, ...over })
        assert.ok(v.guide, JSON.stringify(over))
        assert.equal(v.guideOpen, false, `${device} ${JSON.stringify(over)}`)
        assert.ok(v.guideLabel.length > 0)
      }
  assert.equal(
    view({ support: 'needs-install-ios', device: 'iphone_app' }).guideLabel,
    'Show me how',
  )
})

test('enabled only when the SERVER lists this device; registration is not called delivery', () => {
  assert.equal(view({ permission: 'granted' }).state, 'off')
  assert.equal(view({ onHere: true, serverConfirmed: null }).state, 'checking')
  const gone = view({ onHere: true, serverConfirmed: false })
  assert.equal(gone.title, 'Reconnect notifications')
  const on = view({
    onHere: true,
    serverConfirmed: true,
    permission: 'granted',
  })
  assert.equal(on.state, 'enabled')
  assert.equal(on.title, 'Enabled on this device')
  assert.equal(on.action, null, 'a compact status, no activation controls')
  assert.equal(on.guide, null)
  assert.equal(on.link, null)
  assert.equal(on.body, '', 'no delivery claim before an alert has appeared')
  assert.match(
    view({ onHere: true, serverConfirmed: true, shownHere: true }).body,
    /have appeared/,
  )
})

test('permission now GRANTED: every old permission warning disappears at once', () => {
  for (const lastFailure of [
    timedOut,
    noPrompt,
    { ok: false, reason: 'denied' },
  ])
    for (const recheck of [null, 'still_default', 'denied']) {
      const v = view({
        permission: 'granted',
        lastFailure,
        recheck,
        permissionFailures: 2,
      })
      assert.notEqual(
        v.state,
        'blocked',
        JSON.stringify({ lastFailure, recheck }),
      )
      assert.notEqual(v.state, 'failed')
    }
})

for (const [label, over] of [
  ['previously denied', { permission: 'denied' }],
  [
    'denied just now',
    { permission: 'denied', lastFailure: { ok: false, reason: 'denied' } },
  ],
  ['prompt suppressed', { lastFailure: noPrompt, permissionFailures: 1 }],
  ['request never answered', { lastFailure: timedOut, permissionFailures: 1 }],
]) {
  test(`blocked (${label}): short text, Check again, phone steps one tap away`, () => {
    const v = view(over)
    assert.equal(v.state, 'blocked')
    assert.equal(v.title, 'Notifications need permission')
    assert.equal(v.action, 'recheck', 'never the Enable request again')
    assert.deepEqual(v.guide, allowGuide('android_app'))
    assert.equal(v.guideOpen, false, 'detailed steps are secondary')
  })
}

test('SAMSUNG JOURNEY (view): unanswered -> back with nothing changed -> ask once -> browser setting', () => {
  // tapped Enable, no box, bounded timeout
  assert.equal(view({ busy: true, busyStage: 'permission' }).state, 'waiting')
  const blocked = view({ lastFailure: timedOut, permissionFailures: 1 })
  assert.equal(blocked.action, 'recheck')
  // back from Android settings; the browser still reports "undecided": ONE tap to ask, no steps
  const back = view({
    lastFailure: timedOut,
    permissionFailures: 1,
    recheck: 'still_default',
  })
  assert.equal(back.title, 'One more step')
  assert.equal(back.action, 'ask_again')
  assert.equal(back.actionLabel, 'Allow notifications')
  assert.equal(back.guide, null, 'does not repeat the Android steps')
  // that request was suppressed too: now point at Chrome's own site setting, no more asking
  const still = view({
    lastFailure: noPrompt,
    permissionFailures: 2,
    recheck: 'still_default',
  })
  assert.equal(still.title, 'Still not allowed')
  assert.equal(still.action, 'recheck')
  // says what the browser reports; never claims to know which switch is off
  assert.match(
    still.body,
    /Still not allowed here[\s\S]*check Chrome's setting too/,
  )
  assert.doesNotMatch(still.body, /is (still )?blocking/)
  assert.deepEqual(still.guide, siteGuide('android_app', 'chrome', SITE))
  assert.doesNotMatch(still.guide.join(' '), /App info/)
  assert.ok(still.guide.some((s) => s.includes(SITE)))
})

test('back from settings but the browser still says BLOCKED: browser steps, never a request', () => {
  const v = view({ permission: 'denied', recheck: 'denied' })
  assert.equal(v.title, 'Still not allowed')
  assert.equal(v.action, 'recheck')
  assert.deepEqual(v.guide, siteGuide('android_app', 'chrome', SITE))
  assert.equal(
    v.guideOpen,
    false,
    'the next steps are one tap away, not a wall',
  )
  assert.notEqual(
    view({ permission: 'denied', recheck: 'still_default' }).action,
    'ask_again',
  )
})

test('Samsung Internet gets Samsung Internet steps', () => {
  const v = view({
    permission: 'denied',
    recheck: 'denied',
    browser: 'samsung',
  })
  assert.match(v.body, /Samsung Internet/)
  assert.match(v.guide.join(' '), /Samsung Internet[\s\S]*Sites and downloads/)
  assert.equal(
    browserFamily(
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36',
    ),
    'samsung',
  )
  assert.equal(
    browserFamily(
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) Chrome/131.0 Mobile Safari/537.36',
    ),
    'chrome',
  )
})

test('box closed (dismissed): one tap to ask again, not phone settings', () => {
  const v = view({
    lastFailure: { ok: false, reason: 'dismissed' },
    permissionFailures: 1,
  })
  assert.equal(v.action, 'ask_again')
  assert.equal(v.title, 'One more step')
})

test('permission reads granted but the phone refused to set up alerts: steps + Try again (no prompt)', () => {
  const v = view({
    permission: 'granted',
    lastFailure: {
      ok: false,
      reason: 'subscribe_refused',
      detail: 'NotAllowedError: x',
    },
  })
  assert.equal(v.state, 'blocked')
  assert.equal(v.action, 'retry')
  assert.deepEqual(v.guide, allowGuide('android_app'))
})

test('genuine registration failure: visible explanation and Try again', () => {
  const v = view({
    permission: 'granted',
    lastFailure: { ok: false, reason: 'register_failed', status: 500 },
  })
  assert.equal(v.state, 'failed')
  assert.equal(v.action, 'retry')
  assert.equal(v.actionLabel, 'Try again')
  assert.equal(
    view({
      permission: 'granted',
      lastFailure: { ok: false, reason: 'timeout', stage: 'server' },
    }).state,
    'failed',
  )
})

test('iPhone: one settings level, iPhone wording only, never Android or Chrome steps', () => {
  for (const over of [
    { permission: 'denied' },
    { permission: 'denied', recheck: 'denied' },
    { lastFailure: timedOut, permissionFailures: 2, recheck: 'still_default' },
  ]) {
    const v = view({ ...over, device: 'iphone_app', browser: 'safari' })
    const text = `${v.body} ${(v.guide ?? []).join(' ')}`
    assert.doesNotMatch(
      text,
      /Android|App info|Chrome|Samsung/,
      JSON.stringify(over),
    )
  }
  assert.match(
    view({ permission: 'denied', device: 'iphone_app', browser: 'safari' })
      .body,
    /iPhone Settings/,
  )
  assert.match(
    allowGuide('iphone_app').join(' '),
    /Settings app, then Notifications, then Food4Love/,
  )
})

test('device-specific first steps are short', () => {
  for (const k of [
    'android_app',
    'android_browser',
    'iphone_app',
    'computer',
  ]) {
    assert.ok(allowGuide(k).length <= 3, `${k}: at most 3 steps`)
    assert.match(allowGuide(k).at(-1), /finishes setting up by itself/)
  }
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
    'subscribe_refused',
    'push_service_unavailable',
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
    { recheck: 'still_default', permissionFailures: 1, lastFailure: timedOut },
    { recheck: 'still_default', permissionFailures: 2, lastFailure: noPrompt },
    { permission: 'denied', recheck: 'denied' },
    { support: 'needs-install-ios' },
    { support: 'unsupported' },
    ...failures.map((lastFailure) => ({ lastFailure })),
    ...failures.map((lastFailure) => ({ lastFailure, permission: 'granted' })),
  ]
  for (const device of [
    'android_app',
    'android_browser',
    'iphone_app',
    'computer',
  ])
    for (const browser of ['chrome', 'samsung', 'safari'])
      for (const over of states) {
        const v = view({ ...over, device, browser })
        const text = [
          v.title,
          v.body,
          v.actionLabel ?? '',
          v.link?.label ?? '',
          v.guideLabel,
          ...(v.guide ?? []),
        ]
          .join(' ')
          .replaceAll(SITE, '')
        assert.doesNotMatch(
          text,
          TECH,
          `${device} ${JSON.stringify(over)}: ${text}`,
        )
      }
})
