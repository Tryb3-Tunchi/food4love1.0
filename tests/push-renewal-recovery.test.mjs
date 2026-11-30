// Run with: npm test
// The REAL src/lib/push/client.ts with a fake browser: after the service worker records a rotated
// subscription, the app finishes the renewal for the account that opted in on this browser only,
// never prompts, and never registers the browser to whoever else is signed in.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

register('./helpers/alias-hooks.mjs', import.meta.url)
// A minimal stand-in for the zustand auth store (the real one imports a type Node cannot strip).
// Registered last, so it is resolved first; the test imports the same specifier = same instance.
const storeStub = encodeURIComponent(
  'let profile = null; export const useAuthStore = { getState: () => ({ profile, setProfile: (p) => { profile = p } }) }',
)
const hooks = encodeURIComponent(
  `export async function resolve(s, c, next) { if (s === '@/stores/useAuthStore') return { url: 'data:text/javascript,${storeStub}', shortCircuit: true }; return next(s, c) }`,
)
register(`data:text/javascript,${hooks}`)
process.env.NEXT_PUBLIC_SUPABASE_URL =
  'https://pnqjzlzcvrtkpzhonjft.supabase.co'

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const OLD = 'https://fcm.googleapis.com/fcm/send/old'

// ---- fake browser ----
const storage = new Map()
const localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
}
const cacheStore = new Map()
globalThis.caches = {
  open: async (name) => ({
    match: async (path) => {
      const body = cacheStore.get(`${name}${path}`)
      return body === undefined ? undefined : new Response(body)
    },
    put: async (path, response) =>
      cacheStore.set(`${name}${path}`, await response.text()),
    delete: async (path) => cacheStore.delete(`${name}${path}`),
  }),
  delete: async (name) => {
    for (const k of [...cacheStore.keys()])
      if (k.startsWith(name)) cacheStore.delete(k)
    return true
  },
}
const browser = {
  permission: 'granted',
  prompts: 0,
  subscribes: 0,
  current: null,
}
const makeSub = (endpoint) => ({
  endpoint,
  toJSON: () => ({
    endpoint,
    keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) },
  }),
  unsubscribe: async () => {
    if (browser.current?.endpoint === endpoint) browser.current = null
    return true
  },
})
const reg = {
  active: {},
  pushManager: {
    getSubscription: async () => browser.current,
    subscribe: async () => {
      browser.subscribes++
      browser.current = makeSub('https://fcm.googleapis.com/fcm/send/fresh')
      return browser.current
    },
  },
}
const NotificationFake = {
  get permission() {
    return browser.permission
  },
  requestPermission: async () => {
    browser.prompts++
    return browser.permission
  },
}
globalThis.Notification = NotificationFake
globalThis.window = {
  localStorage,
  isSecureContext: true,
  matchMedia: () => ({ matches: true }),
  dispatchEvent: () => true,
  PushManager: {},
  Notification: NotificationFake,
}
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    serviceWorker: {
      getRegistration: async () => reg,
      ready: Promise.resolve(reg),
    },
    userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile',
    maxTouchPoints: 5,
    platform: 'Linux',
  },
})
// the server: answers like /api/push/subscriptions does for the session account
const server = { session: A, posts: [], reply: null }
globalThis.fetch = async (url, init = {}) => {
  if ((init.method ?? 'GET') !== 'POST') return new Response('{}')
  const body = JSON.parse(init.body)
  server.posts.push(body)
  if (server.reply) return server.reply(body)
  if (body.expectedUserId !== server.session)
    return Response.json({ code: 'account_changed' }, { status: 409 })
  return Response.json({ id: 'device-renewed' })
}

const client = await import('../src/lib/push/client.ts')
const { useAuthStore } = await import('@/stores/useAuthStore')

function reset({
  owner = A,
  signedIn = A,
  sub = 'https://fcm.googleapis.com/fcm/send/new',
  marker = OLD,
} = {}) {
  storage.clear()
  cacheStore.clear()
  if (owner) storage.set('food4love-push-owner', owner)
  browser.permission = 'granted'
  browser.prompts = 0
  browser.subscribes = 0
  browser.current = sub ? makeSub(sub) : null
  server.session = signedIn
  server.posts = []
  server.reply = null
  useAuthStore.getState().setProfile(signedIn ? { id: signedIn } : null)
  if (marker !== undefined)
    cacheStore.set(
      'food4love-push-diagnostics/__f4l/push-renewal',
      JSON.stringify({ oldEndpoint: marker, at: new Date().toISOString() }),
    )
}
const markerLeft = () =>
  cacheStore.has('food4love-push-diagnostics/__f4l/push-renewal')

test('the owner finishes a renewal: old endpoint swapped, no prompt, marker cleared', async () => {
  reset()
  assert.equal(await client.recoverRenewedSubscription(A), true)
  assert.equal(server.posts.length, 1)
  assert.equal(server.posts[0].expectedUserId, A)
  assert.equal(server.posts[0].oldEndpoint, OLD)
  assert.equal(
    server.posts[0].subscription.endpoint,
    'https://fcm.googleapis.com/fcm/send/new',
  )
  assert.equal(browser.prompts, 0)
  assert.equal(client.currentDeviceId(), 'device-renewed')
  assert.equal(markerLeft(), false)
})

test('another account signed in: nothing is sent, the browser is not given to them', async () => {
  reset({ owner: A, signedIn: B })
  assert.equal(await client.recoverRenewedSubscription(B), false)
  assert.equal(server.posts.length, 0)
  // ...and the sign-in guard then cancels A's subscription and the marker
  await client.dropSubscriptionIfNotOwnedBy(B)
  assert.equal(browser.current, null)
  assert.equal(markerLeft(), false)
})

test('a subscription the push service dropped is re-created silently (permission already granted)', async () => {
  reset({ sub: null })
  assert.equal(await client.recoverRenewedSubscription(A), true)
  assert.equal(browser.subscribes, 1)
  assert.equal(browser.prompts, 0, 'never a permission prompt')
  assert.equal(
    server.posts[0].subscription.endpoint,
    'https://fcm.googleapis.com/fcm/send/fresh',
  )
})

test('permission withdrawn: nothing is sent or subscribed, marker discarded', async () => {
  reset({ sub: null })
  browser.permission = 'default'
  assert.equal(await client.recoverRenewedSubscription(A), false)
  assert.equal(server.posts.length, 0)
  assert.equal(browser.subscribes, 0)
  assert.equal(browser.prompts, 0)
  assert.equal(markerLeft(), false)
})

test('a browser where nobody opted in is never subscribed', async () => {
  reset({ owner: null, sub: null })
  assert.equal(await client.recoverRenewedSubscription(A), false)
  assert.equal(browser.subscribes, 0)
  assert.equal(server.posts.length, 0)
})

test('session changed under the request (409): nothing stored, marker kept for the right account', async () => {
  reset()
  server.session = B // the cookie that reaches the server is now B's
  assert.equal(await client.recoverRenewedSubscription(A), false)
  assert.equal(client.currentDeviceId(), null)
  assert.equal(markerLeft(), true)
})

test('server unreachable: marker kept, retried at the next app start', async () => {
  reset()
  server.reply = () => {
    throw new TypeError('Failed to fetch')
  }
  assert.equal(await client.recoverRenewedSubscription(A), false)
  assert.equal(markerLeft(), true)
  server.reply = null
  await client.refreshOwnDevice(A)
  assert.equal(markerLeft(), false)
  assert.equal(client.currentDeviceId(), 'device-renewed')
})

test('a rotation is finished at once, even if the daily refresh ran minutes ago', async () => {
  reset()
  storage.set('food4love-push-refreshed-at', String(Date.now()))
  await client.refreshOwnDevice(A)
  assert.equal(server.posts.length, 1)
  assert.equal(server.posts[0].oldEndpoint, OLD)
})

test('turning notifications off discards a pending renewal', async () => {
  reset()
  await client.disablePush()
  assert.equal(markerLeft(), false)
  assert.equal(await client.recoverRenewedSubscription(A), false)
  assert.equal(server.posts.length, 0)
})

// ---- returning from the phone's settings: resume only for the account that tapped Enable ----

test('tap Enable while blocked, allow in phone settings, come back: finishes with no new prompt', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'denied'
  const first = await client.enablePush(A)
  assert.equal(first.reason, 'denied')
  assert.equal(client.wantsPushFor(A), true, 'the tap is remembered')
  browser.permission = 'granted' // the person allowed it in Android/iPhone settings
  const prompts = browser.prompts
  const r = await client.resumeIfOptedIn(A)
  assert.equal(r.ok, true)
  assert.equal(browser.prompts, prompts, 'no second permission request')
  assert.equal(server.posts.at(-1).expectedUserId, A)
  assert.equal(
    client.currentDeviceId(),
    'device-renewed',
    'success only after the server answered',
  )
  assert.equal(client.wantsPushFor(A), false, 'cleared once done')
})

test('nobody tapped Enable here: coming back never registers the device', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  assert.equal(await client.resumeIfOptedIn(A), null)
  assert.equal(server.posts.length, 0)
  assert.equal(browser.subscribes, 0)
})

test('still not allowed when coming back: nothing happens, the tap stays remembered', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'denied'
  await client.enablePush(A)
  assert.equal(await client.resumeIfOptedIn(A), null)
  assert.equal(client.wantsPushFor(A), true)
})

test("account switch: A's unfinished Enable never registers the device for B", async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'denied'
  await client.enablePush(A)
  useAuthStore.getState().setProfile({ id: B })
  server.session = B
  await client.dropSubscriptionIfNotOwnedBy(B) // what the sign-in guard runs
  browser.permission = 'granted'
  assert.equal(client.wantsPushFor(A), false, "A's request is forgotten")
  assert.equal(await client.resumeIfOptedIn(B), null)
  assert.equal(await client.resumeIfOptedIn(A), null)
  assert.equal(server.posts.length, 0)
})

test('resume refuses when the signed-in account is not the one asking', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'denied'
  await client.enablePush(A)
  browser.permission = 'granted'
  useAuthStore.getState().setProfile({ id: B })
  assert.equal(await client.resumeIfOptedIn(A), null)
  assert.equal(server.posts.length, 0)
})

test('repeated taps: one attempt at a time, the second is told to wait', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  const [a, b] = await Promise.all([client.enablePush(A), client.enablePush(A)])
  assert.deepEqual([a.ok, b.reason], [true, 'in_progress'])
  assert.equal(server.posts.length, 1)
})

test('registration refused by the server: no success, Enable is still remembered for a retry', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  server.reply = () => Response.json({}, { status: 500 })
  const r = await client.enablePush(A)
  assert.equal(r.reason, 'register_failed')
  assert.equal(client.currentDeviceId(), null)
  server.reply = null
  assert.equal((await client.enablePush(A)).ok, true, 'Try again works')
})

test('the remembered Enable expires after a day; turning off forgets it at once', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  storage.set(
    'food4love-push-wants-on',
    JSON.stringify({ userId: A, at: Date.now() - 25 * 3600 * 1000 }),
  )
  assert.equal(client.wantsPushFor(A), false)
  browser.permission = 'denied'
  await client.enablePush(A)
  await client.disablePush()
  assert.equal(client.wantsPushFor(A), false)
})

// ---- SAMSUNG REGRESSION: "Check again" reads the permission and never asks again ----
// The reported loop: Enable -> no box -> timeout -> "Notifications are turned off" -> the
// "I have turned them on" button re-ran the SAME request -> no box -> ... (the button was wired to
// turnOn). recheckPermission() is now what that button runs. Simulated with a fake browser: the
// unanswered request is reproduced by a browser that never shows a box (permission stays
// 'default'); the 15 s time limit itself is covered with short timers in push-permission.test.mjs.

test('SAMSUNG REGRESSION: back from settings with nothing changed, Check again asks nothing and stays put', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'default'
  NotificationFake.requestPermission = async () => {
    browser.prompts++
    return 'default' // the phone suppressed the box: no answer, nothing changes
  }
  try {
    const first = await client.enablePush(A) // 1-5: tap, no box, ends in the blocked state
    assert.equal(first.ok, false)
    assert.equal(browser.prompts, 1)
    // 6-7: opened Android settings, came back without changing anything
    assert.equal(await client.resumeIfOptedIn(A), null, 'nothing to resume')
    // 8-10: taps Check again, twice
    for (let i = 0; i < 2; i++) {
      const r = await client.recheckPermission(A)
      assert.deepEqual(r, { kind: 'still_default' })
    }
    assert.equal(
      browser.prompts,
      1,
      'no new permission request from Check again',
    )
    assert.equal(browser.subscribes, 0)
    assert.equal(server.posts.length, 0)
    assert.equal(
      client.wantsPushFor(A),
      true,
      'still finishes by itself if allowed later',
    )
  } finally {
    NotificationFake.requestPermission = async () => {
      browser.prompts++
      return browser.permission
    }
  }
})

test('SAMSUNG SUCCESS: allowed in Android settings, Check again finishes setup without a prompt', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'denied'
  assert.equal((await client.enablePush(A)).reason, 'denied')
  browser.permission = 'granted' // the person turned on Allow notifications
  const stages = []
  const r = await client.recheckPermission(A, (s) => stages.push(s))
  assert.equal(r.kind, 'granted')
  assert.equal(r.result.ok, true)
  assert.equal(browser.prompts, 0, 'never asked')
  assert.deepEqual(stages, ['setting_up'])
  assert.equal(server.posts.at(-1).expectedUserId, A)
  assert.equal(
    client.currentDeviceId(),
    'device-renewed',
    'only after the server answered',
  )
})

test('Check again while still blocked: denied, nothing asked or sent', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'denied'
  assert.deepEqual(await client.recheckPermission(A), { kind: 'denied' })
  assert.equal(browser.prompts, 0)
  assert.equal(server.posts.length, 0)
})

test('Check again after an account switch never registers the device for the other account', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'granted'
  useAuthStore.getState().setProfile({ id: B })
  const r = await client.recheckPermission(A)
  assert.equal(r.kind, 'granted')
  assert.equal(r.result.reason, 'account_changed')
  assert.equal(server.posts.length, 0)
  assert.equal(browser.subscribes, 0)
})

test('previously granted (Android or iPhone): Enable goes straight to setup, no prompt', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'granted'
  assert.equal((await client.enablePush(A)).ok, true)
  assert.equal(browser.prompts, 0)
})

test('first-time approval: one prompt, then the server confirms', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'default'
  NotificationFake.requestPermission = async () => {
    browser.prompts++
    await new Promise((r) => setTimeout(r, 900)) // a person reading the box
    browser.permission = 'granted'
    return 'granted'
  }
  try {
    const r = await client.enablePush(A)
    assert.equal(r.ok, true)
    assert.equal(browser.prompts, 1)
    assert.equal(client.currentDeviceId(), 'device-renewed')
  } finally {
    NotificationFake.requestPermission = async () => {
      browser.prompts++
      return browser.permission
    }
  }
})

// ---- evidence and return-path fixes (2026-11-30) ----

test('a refused subscribe keeps the browser reason (it used to be thrown away)', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  const realSubscribe = reg.pushManager.subscribe
  reg.pushManager.subscribe = async () => {
    const e = new Error('Registration failed - permission denied')
    e.name = 'NotAllowedError'
    throw e
  }
  try {
    const r = await client.enablePush(A)
    assert.equal(r.reason, 'subscribe_refused')
    assert.match(r.detail, /^NotAllowedError: Registration failed/)
    assert.equal(server.posts.length, 0)
  } finally {
    reg.pushManager.subscribe = realSubscribe
  }
})

test('the activation log records each step without addresses or account ids', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  storage.delete('food4love-push-trace')
  await client.enablePush(A)
  const log = storage.get('food4love-push-trace')
  assert.match(log, /enable: start/)
  assert.match(log, /enable: result.*ok/)
  assert.doesNotMatch(log, /fcm\.googleapis|https?:|00000000-0000-4000-8000/)
})

test('a re-sync never runs while an activation is registering the same browser', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  let release
  server.reply = (body) =>
    new Promise(
      (r) => (release = () => r(Response.json({ id: 'device-renewed' }))),
    )
  const running = client.enablePush(A)
  await new Promise((r) => setTimeout(r, 20)) // subscribed, waiting for the server
  assert.equal(await client.resyncThisDevice(A), false, 'skipped')
  release()
  assert.equal((await running).ok, true)
  assert.equal(server.posts.length, 1, 'one registration, not two')
})

test('permission already blocked: opening the steps is the opt-in, so the return finishes setup', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'denied'
  assert.equal(client.wantsPushFor(A), false, 'no Enable tap yet')
  client.rememberOptIn(A) // "How do I allow them?"
  browser.permission = 'granted' // allowed in iPhone / Android settings
  const r = await client.resumeIfOptedIn(A)
  assert.equal(r.ok, true)
  assert.equal(browser.prompts, 0)
  assert.equal(server.posts.at(-1).expectedUserId, A)
})

test('a fresh registration counts as the daily refresh: no second send at the next app start', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  cacheStore.clear() // reset() falls back to its default renewal marker; this case has none
  assert.equal((await client.enablePush(A)).ok, true)
  await client.refreshOwnDevice(A)
  assert.equal(server.posts.length, 1)
})

test('"No box appeared?": stops waiting at once, asks nothing more, and a later Allow still finishes', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  cacheStore.clear()
  browser.permission = 'default'
  NotificationFake.requestPermission = () => {
    browser.prompts++
    return new Promise(() => {}) // the Samsung case: no box, no answer
  }
  try {
    const started = Date.now()
    const running = client.enablePush(A)
    await new Promise((r) => setTimeout(r, 50))
    assert.equal(client.stopWaitingForPermission(), true)
    const r = await running
    assert.deepEqual([r.reason, r.stage], ['timeout', 'permission'])
    assert.ok(Date.now() - started < 2_000, 'not the 15 s limit')
    assert.equal(
      client.stopWaitingForPermission(),
      false,
      'nothing left to stop',
    )
    assert.equal(browser.prompts, 1)
    assert.equal(server.posts.length, 0)
    // the person allows it later (box finally answered, or in settings): resumed, no new prompt
    browser.permission = 'granted'
    const later = await client.resumeIfOptedIn(A)
    assert.equal(later.ok, true)
    assert.equal(browser.prompts, 1)
    assert.equal(server.posts.length, 1)
  } finally {
    NotificationFake.requestPermission = async () => {
      browser.prompts++
      return browser.permission
    }
  }
})

test('permission already denied: no waiting at all', async () => {
  reset({ owner: null, sub: null, marker: undefined })
  browser.permission = 'denied'
  const started = Date.now()
  assert.equal((await client.enablePush(A)).reason, 'denied')
  assert.ok(Date.now() - started < 200)
  assert.equal(browser.prompts, 0)
})
