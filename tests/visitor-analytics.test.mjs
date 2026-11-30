// Run with: npm test
//
// Visitor analytics: the measurement rules, the four collection states, the cache key, the polling limits and
// the browser-side ids. No real service is contacted: the database is a recording fake.

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { register } from 'node:module'
import { fileURLToPath } from 'node:url'

import {
  collectionState,
  computeOnline,
  computeVisitorStats,
  COLLECTION_COPY,
} from '../src/lib/admin/intelligence/visitorMath.ts'
import {
  TtlCache,
  sectionCacheKey,
  sectionTtlMs,
} from '../src/lib/admin/intelligence/statsCache.ts'
import {
  resolveRange,
  startOfAdminDay,
} from '../src/lib/admin/intelligence/dateRange.ts'

register('./helpers/alias-hooks.mjs', import.meta.url)

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
// 2026-11-30 00:00 in Lagos (UTC+1) is 2026-11-29 23:00 UTC
const LAGOS_MIDNIGHT = Date.UTC(2026, 10, 29, 23, 0, 0)
const sess = (visitor, start, seenAfterMs = 0, user = null) => ({
  visitor_id: visitor,
  started_at: start,
  last_seen_at: start + seenAfterMs,
  user_id: user,
})

// ================================================================== measurement rules
test('a visitor returning every day is ONE unique visitor, first-time once and returning afterwards', () => {
  const v = 'visitor-a'
  const sessions = [0, 1, 2, 3, 4].map((d) =>
    sess(v, LAGOS_MIDNIGHT - (4 - d) * DAY + 10 * HOUR),
  )
  const all = computeVisitorStats(
    sessions,
    LAGOS_MIDNIGHT - 5 * DAY,
    LAGOS_MIDNIGHT + DAY,
  )
  assert.deepEqual(
    [all.visits, all.uniqueVisitors, all.firstTimeVisitors],
    [5, 1, 1],
    'five visits, but one visitor, who was first-time in this window',
  )
  // adding five daily numbers would say 5: the correct lifetime figure is 1
  const eachDay = [0, 1, 2, 3, 4].map(
    (d) =>
      computeVisitorStats(
        sessions,
        LAGOS_MIDNIGHT - (4 - d) * DAY,
        LAGOS_MIDNIGHT - (3 - d) * DAY,
      ).uniqueVisitors,
  )
  assert.equal(
    eachDay.reduce((a, b) => a + b, 0),
    5,
  )
  assert.equal(all.uniqueVisitors, 1)
  // on the last day they are RETURNING, not first-time
  const lastDay = computeVisitorStats(
    sessions,
    LAGOS_MIDNIGHT,
    LAGOS_MIDNIGHT + DAY,
  )
  assert.deepEqual(
    [
      lastDay.uniqueVisitors,
      lastDay.firstTimeVisitors,
      lastDay.returningVisitors,
    ],
    [1, 0, 1],
  )
})

test('several sessions of one visitor in a period are several visits but one unique visitor', () => {
  const day = LAGOS_MIDNIGHT + 8 * HOUR
  const sessions = [
    sess('v1', day),
    sess('v1', day + 2 * HOUR),
    sess('v1', day + 5 * HOUR),
    sess('v2', day + HOUR),
  ]
  const s = computeVisitorStats(sessions, LAGOS_MIDNIGHT, LAGOS_MIDNIGHT + DAY)
  assert.deepEqual(
    [s.visits, s.uniqueVisitors, s.firstTimeVisitors, s.returningVisitors],
    [4, 2, 2, 0],
  )
})

test('first-time plus returning always equals unique visitors, and nobody is in both', () => {
  const sessions = [
    sess('old', LAGOS_MIDNIGHT - 10 * DAY),
    sess('old', LAGOS_MIDNIGHT + HOUR),
    sess('new', LAGOS_MIDNIGHT + 2 * HOUR),
    sess('new', LAGOS_MIDNIGHT + 9 * HOUR),
    sess('gone', LAGOS_MIDNIGHT - 3 * DAY),
  ]
  const s = computeVisitorStats(sessions, LAGOS_MIDNIGHT, LAGOS_MIDNIGHT + DAY)
  assert.equal(s.uniqueVisitors, 2)
  assert.equal(s.firstTimeVisitors + s.returningVisitors, s.uniqueVisitors)
  assert.deepEqual([s.firstTimeVisitors, s.returningVisitors], [1, 1])
})

test('a brand-new visitor who comes back later the SAME day stays first-time (the old rule moved them to returning)', () => {
  const sessions = [
    sess('x', LAGOS_MIDNIGHT + HOUR),
    sess('x', LAGOS_MIDNIGHT + 5 * HOUR),
  ]
  const s = computeVisitorStats(sessions, LAGOS_MIDNIGHT, LAGOS_MIDNIGHT + DAY)
  assert.deepEqual([s.firstTimeVisitors, s.returningVisitors], [1, 0])
})

test('Lagos midnight: a visit 23:50 -> 00:10 is a visitor on BOTH days but ONE visit, counted where it started', () => {
  const start = LAGOS_MIDNIGHT - 10 * MIN // 23:50 Lagos
  const sessions = [sess('night-owl', start, 20 * MIN)] // last seen 00:10 Lagos
  const before = computeVisitorStats(
    sessions,
    LAGOS_MIDNIGHT - DAY,
    LAGOS_MIDNIGHT,
  )
  const after = computeVisitorStats(
    sessions,
    LAGOS_MIDNIGHT,
    LAGOS_MIDNIGHT + DAY,
  )
  assert.deepEqual([before.visits, before.uniqueVisitors], [1, 1])
  assert.deepEqual([after.visits, after.uniqueVisitors], [0, 1])
  assert.equal(after.returningVisitors, 1, 'they first visited before midnight')
  assert.equal(before.firstTimeVisitors, 1)
})

test('"today" is cut at Lagos midnight, not UTC midnight, and the week and month windows follow', () => {
  const now = LAGOS_MIDNIGHT + 30 * MIN // 00:30 Lagos on 30 Nov = 23:30 UTC on 29 Nov
  const today = resolveRange({ range: 'today' }, now)
  assert.equal(Date.parse(today.from), LAGOS_MIDNIGHT)
  assert.equal(startOfAdminDay(now), LAGOS_MIDNIGHT)
  // 23:30 UTC is still "yesterday" in UTC terms; in Lagos it is already the new day
  assert.equal(new Date(now).getUTCDate(), 29)
  const week = resolveRange({ range: '7d' }, now)
  assert.equal(Date.parse(week.from), LAGOS_MIDNIGHT - 6 * DAY)
  const month = resolveRange({ range: '30d' }, now)
  assert.equal(Date.parse(month.from), LAGOS_MIDNIGHT - 29 * DAY)
  // someone who visited at 23:40 Lagos (yesterday) is not a "today" visitor unless still active after midnight
  const sessions = [
    sess('late', LAGOS_MIDNIGHT - 20 * MIN, 5 * MIN),
    sess('early', LAGOS_MIDNIGHT + 10 * MIN),
  ]
  const s = computeVisitorStats(sessions, today.from, today.to)
  assert.equal(s.uniqueVisitors, 1)
})

test('online now: distinct visitors in the last two minutes, signed-in counted inside that, no double count', () => {
  const now = Date.UTC(2026, 10, 30, 12, 0, 0)
  const sessions = [
    sess('a', now - 30_000, 0), // 30 s ago
    sess('a', now - 3600_000, 3500_000), // the same browser's older session
    sess('b', now - 100_000, 0, 'member-1'), // 100 s ago, signed in
    sess('c', now - 130_000, 0), // 130 s ago: gone
  ]
  const o = computeOnline(sessions, now)
  assert.deepEqual(o, { visitorsOnline: 2, signedInOnline: 1 })
  // two tabs of one browser share a session id, so they are one row: still one visitor
  assert.equal(
    computeOnline([sess('a', now), sess('a', now)], now).visitorsOnline,
    1,
  )
})

// ================================================================== collection states
test('the dashboard distinguishes disabled, unavailable, enabled-with-zero and working', () => {
  assert.equal(
    collectionState({
      enabled: false,
      readFailed: false,
      totalRecordedVisits: 0,
    }),
    'disabled',
  )
  assert.equal(
    collectionState({
      enabled: false,
      readFailed: true,
      totalRecordedVisits: null,
    }),
    'disabled',
    'off is reported as off even if the tables cannot be read',
  )
  assert.equal(
    collectionState({
      enabled: true,
      readFailed: true,
      totalRecordedVisits: null,
    }),
    'unavailable',
  )
  assert.equal(
    collectionState({
      enabled: true,
      readFailed: false,
      totalRecordedVisits: null,
    }),
    'unavailable',
  )
  assert.equal(
    collectionState({
      enabled: true,
      readFailed: false,
      totalRecordedVisits: 0,
    }),
    'no_visitors_yet',
  )
  assert.equal(
    collectionState({
      enabled: true,
      readFailed: false,
      totalRecordedVisits: 7,
    }),
    'working',
  )
  const titles = new Set(Object.values(COLLECTION_COPY).map((c) => c.title))
  assert.equal(titles.size, 4, 'four different messages')
  assert.match(COLLECTION_COPY.disabled.body, /not "zero visitors"/)
  assert.match(COLLECTION_COPY.no_visitors_yet.body, /nobody has accepted yet/)
})

// ================================================================== cache
test('the section cache key does not change with the request time for rolling ranges (it did, so it never hit)', () => {
  const requestAt = (now) => {
    const r = resolveRange({ range: '30d' }, now)
    return {
      r,
      key: sectionCacheKey({
        section: 'visitors',
        preset: r.preset,
        from: r.from,
        to: r.to,
      }),
    }
  }
  const a = requestAt(LAGOS_MIDNIGHT + 5 * HOUR)
  const b = requestAt(LAGOS_MIDNIGHT + 5 * HOUR + 20_000)
  assert.notEqual(a.r.to, b.r.to, 'the resolved end moves with the clock')
  assert.equal(a.key, b.key, 'but the cache key does not')
  const oldKey = (r) => ['visitors', r.preset, r.from, r.to, null].join('|')
  assert.notEqual(
    oldKey(a.r),
    oldKey(b.r),
    'the previous key differed on every request',
  )
  // a new Lagos day is a new key
  assert.notEqual(a.key, requestAt(LAGOS_MIDNIGHT + DAY + HOUR).key)
  // custom ranges are keyed by the dates typed; different sections and countries never share an entry
  const k = (over) =>
    sectionCacheKey({
      section: 'geography',
      preset: 'custom',
      from: '2026-11-01T23:00:00Z',
      to: '2026-11-10T23:00:00Z',
      requestedTo: '2026-11-10',
      ...over,
    })
  assert.equal(
    k({}),
    k({ to: '2026-11-11T09:00:00Z' }),
    'a custom range ending today does not drift',
  )
  assert.notEqual(k({}), k({ requestedTo: '2026-11-09' }))
  assert.notEqual(k({}), k({ country: 'NG' }))
  assert.notEqual(k({}), k({ section: 'visitors' }))
})

test('the cache serves a repeat within its time-to-live and refetches after it', () => {
  const cache = new TtlCache(15_000)
  cache.set('k', { n: 1 }, 1000)
  assert.deepEqual(cache.get('k', 1000 + 14_999), { n: 1 })
  assert.equal(cache.get('k', 1000 + 15_000), undefined)
  assert.equal(sectionTtlMs('live'), 0, 'live is never cached')
  assert.equal(sectionTtlMs('visitor-stats'), 15_000)
  assert.equal(sectionTtlMs('visitors'), 30_000)
})

// ================================================================== server module with a fake database
function fakeAdmin({ rpcImpl, presence = 3 }) {
  const calls = []
  const builder = {
    select() {
      return builder
    },
    gte() {
      return builder
    },
    lt() {
      return builder
    },
    or() {
      return builder
    },
    then(resolve) {
      resolve({ count: presence, error: null })
    },
  }
  return {
    calls,
    rpc: async (fn, args) => {
      calls.push(fn)
      return rpcImpl(fn, args)
    },
    from: () => builder,
  }
}

const cannedRpc = (fn) => {
  const rows = {
    analytics_visitor_stats: [
      {
        visits: 10,
        unique_visitors: 4,
        first_time_visitors: 3,
        returning_visitors: 1,
        signed_in_visitors: 2,
        page_views: 25,
      },
    ],
    analytics_visitor_totals: [
      {
        total_visits: 90,
        unique_visitors: 40,
        total_page_views: 250,
        first_recorded_at: '2026-11-01T10:00:00Z',
        last_recorded_at: '2026-11-30T09:00:00Z',
      },
    ],
    analytics_online_now: [{ visitors_online: 5, signed_in_online: 2 }],
    analytics_visitor_series: [
      { bucket_index: 0, visits: 2, unique_visitors: 1 },
    ],
    analytics_page_view_series: [{ bucket_index: 0, page_views: 3 }],
  }[fn]
  return { data: rows, error: null }
}

test('visitor stats: exact figures come from the database functions, one query per distinct window', async () => {
  process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = 'true'
  const { getVisitorStats, clearVisitorStatsMemo } =
    await import('../src/lib/admin/intelligence/server/visitorStats.ts')
  clearVisitorStatsMemo()
  const admin = fakeAdmin({ rpcImpl: cannedRpc })
  const now = Date.UTC(2026, 10, 30, 12, 0, 0)
  const stats = await getVisitorStats(
    admin,
    resolveRange({ range: '30d' }, now),
    now,
  )
  assert.equal(stats.available, true)
  assert.equal(stats.collection.state, 'working')
  const m = stats.metrics
  assert.equal(m.uniqueVisitors.value, 4)
  assert.equal(
    m.uniqueVisitors.total,
    40,
    'the big number is every browser recorded so far',
  )
  assert.equal(m.visits.total, 90)
  assert.equal(m.onlineNow.value, 5)
  assert.equal(
    m.membersOnline.value,
    3,
    'registered members come from presence, separately',
  )
  assert.equal(stats.online.anonymousVisitors, 3)
  assert.match(stats.measurement, /not one person/)
  // the 30-day card shares its window with the selected range: not asked twice
  const statCalls = admin.calls.filter(
    (c) => c === 'analytics_visitor_stats',
  ).length
  assert.ok(statCalls <= 8, `at most 8 period queries, got ${statCalls}`)
  assert.equal(
    admin.calls.length <= 13,
    true,
    `bounded queries per refresh, got ${admin.calls.length}`,
  )
})

test('visitor stats: enabled with an empty database says "no visitors yet", not an error and not zero-as-fact', async () => {
  process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = 'true'
  const { getVisitorStats, clearVisitorStatsMemo } =
    await import('../src/lib/admin/intelligence/server/visitorStats.ts')
  clearVisitorStatsMemo()
  const empty = (fn) => {
    if (fn === 'analytics_visitor_totals')
      return {
        data: [
          {
            total_visits: 0,
            unique_visitors: 0,
            total_page_views: 0,
            first_recorded_at: null,
            last_recorded_at: null,
          },
        ],
        error: null,
      }
    if (fn === 'analytics_online_now')
      return {
        data: [{ visitors_online: 0, signed_in_online: 0 }],
        error: null,
      }
    if (fn === 'analytics_visitor_stats')
      return {
        data: [
          {
            visits: 0,
            unique_visitors: 0,
            first_time_visitors: 0,
            returning_visitors: 0,
            signed_in_visitors: 0,
            page_views: 0,
          },
        ],
        error: null,
      }
    return { data: [], error: null }
  }
  const stats = await getVisitorStats(
    fakeAdmin({ rpcImpl: empty, presence: 0 }),
    resolveRange({ range: '7d' }),
  )
  assert.equal(stats.available, true)
  assert.equal(stats.collection.state, 'no_visitors_yet')
})

test('visitor stats: switched off, missing functions and a database error are each reported as such', async () => {
  const { getVisitorStats, clearVisitorStatsMemo } =
    await import('../src/lib/admin/intelligence/server/visitorStats.ts')
  clearVisitorStatsMemo()
  const missing = () => ({
    data: null,
    error: { code: 'PGRST202', message: 'function not found' },
  })
  const broken = () => ({
    data: null,
    error: { code: '57014', message: 'statement timeout' },
  })

  process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = 'true'
  const m = await getVisitorStats(
    fakeAdmin({ rpcImpl: missing }),
    resolveRange({ range: '30d' }),
  )
  assert.equal(m.available, false)
  assert.equal(m.cause, 'missing')
  assert.equal(m.collection.state, 'unavailable')
  const b = await getVisitorStats(
    fakeAdmin({ rpcImpl: broken }),
    resolveRange({ range: '30d' }),
  )
  assert.equal(b.available, false)
  assert.equal(b.cause, 'error')
  assert.equal(b.collection.state, 'unavailable')

  process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = 'false'
  const off = await getVisitorStats(
    fakeAdmin({ rpcImpl: cannedRpc }),
    resolveRange({ range: '30d' }),
  )
  assert.equal(off.available, true)
  assert.equal(
    off.collection.state,
    'disabled',
    'historical numbers may show, but the state says collection is off',
  )
  const offBroken = await getVisitorStats(
    fakeAdmin({ rpcImpl: missing }),
    resolveRange({ range: '30d' }),
  )
  assert.equal(offBroken.collection.state, 'disabled')
  delete process.env.NEXT_PUBLIC_ANALYTICS_ENABLED
})

// ================================================================== wiring, privacy and polling limits
test('the new section needs the analytics permission, and only that light section is polled', () => {
  const route = read('src/app/api/admin/intelligence/[section]/route.ts')
  assert.match(route, /'visitor-stats': 'analytics:view'/)
  assert.ok(
    route.indexOf('getAdminUser(needed)') <
      route.indexOf('createAdminClient()'),
    'permission is checked before the database is touched',
  )
  for (const page of [
    'src/app/admin/page.tsx',
    'src/app/admin/analytics/visitors/page.tsx',
  ]) {
    const src = read(page)
    assert.match(
      src,
      /'intelligence\/visitor-stats',\s*params,\s*30_000/,
      `${page} polls the light section every 30 s`,
    )
    // the heavy sections are loaded once (plus the Refresh button), never on a timer
    assert.doesNotMatch(
      src,
      /'intelligence\/(overview|visitors)',\s*params,\s*\d/,
      page,
    )
  }
  assert.match(
    read('src/app/admin/live/page.tsx'),
    /'intelligence\/live',\s*\{\},\s*20_000/,
  )
})

test('the SQL functions are server-only and read-only, and no new data is collected', () => {
  const sql = read('supabase-migration-visitor-analytics-aggregates.sql')
  for (const fn of [
    'analytics_visitor_stats',
    'analytics_visitor_totals',
    'analytics_online_now',
    'analytics_visitor_series',
    'analytics_page_view_series',
  ]) {
    assert.match(
      sql,
      new RegExp(
        `revoke all on function public\\.${fn}\\([^)]*\\) from public, anon, authenticated;`,
      ),
      fn,
    )
    assert.match(
      sql,
      new RegExp(
        `grant execute on function public\\.${fn}\\([^)]*\\) to service_role;`,
      ),
      fn,
    )
  }
  const executable = sql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
  assert.doesNotMatch(
    executable,
    /\b(insert|update|delete|truncate|drop table|create table|alter table)\b/i,
  )
  assert.match(sql, /^begin;/m)
  assert.match(sql, /^commit;/m)
})

test('consent, Global Privacy Control and the heartbeat timing are untouched', () => {
  const client = read('src/lib/analytics/client.ts')
  assert.match(client, /globalPrivacyControl/)
  assert.match(client, /x-f4l-consent/)
  assert.match(client, /process\.env\.NEXT_PUBLIC_ANALYTICS_ENABLED === 'true'/)
  const presence = read('src/lib/admin/intelligence/presence.ts')
  assert.match(presence, /HEARTBEAT_SECONDS = 45/)
  assert.match(presence, /ONLINE_WINDOW_SECONDS = 120/)
  const collect = read('src/app/api/analytics/collect/route.ts')
  for (const guard of [
    'sec-gpc',
    'x-f4l-consent',
    'isSameOrigin',
    'createLimiter',
    'BOT.test',
  ])
    assert.ok(collect.includes(guard), guard)
})

// ================================================================== browser ids (tabs opening at the same instant)
test('two tabs that create a visitor id at the same instant end up with ONE id', async () => {
  process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = 'true'
  const store = new Map()
  const sent = []
  let raced = false
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => {
        store.set(k, v)
        // the OTHER tab writes its own id right after ours, before we read back
        if (k === 'food4love-vid' && !raced) {
          raced = true
          store.set(
            k,
            JSON.stringify({
              id: '11111111-1111-4111-8111-111111111111',
              created: Date.now(),
            }),
          )
        }
      },
      removeItem: (k) => store.delete(k),
    },
    location: { pathname: '/waitlist', search: '' },
    innerWidth: 1280,
    dispatchEvent: () => {},
  }
  globalThis.document = { referrer: '' }
  // a browser-wide exclusive lock, as the Web Locks API provides (one holder at a time)
  let held = Promise.resolve()
  const locks = {
    request: (_name, callback) => {
      const run = held.then(() => callback())
      held = run.catch(() => {})
      return run
    },
  }
  Object.defineProperty(globalThis, 'navigator', {
    value: { locks },
    configurable: true,
  })
  const flush = () => new Promise((resolve) => setTimeout(resolve, 20))
  globalThis.fetch = async (url, init) => {
    sent.push(JSON.parse(init.body))
    return { ok: true }
  }
  const client = await import('../src/lib/analytics/client.ts')
  store.set(client.CONSENT_KEY, 'accepted')
  client.heartbeat() // tab A
  client.heartbeat() // tab B (same storage)
  await flush()
  assert.equal(sent.length, 2)
  assert.equal(
    sent[0].visitor_id,
    sent[1].visitor_id,
    'both tabs report the same visitor',
  )
  assert.equal(sent[0].session_id, sent[1].session_id, 'and share one session')
  assert.equal(sent[0].is_returning, false)
  // declining removes every identifier
  client.setConsent('declined')
  assert.equal(store.has('food4love-vid'), false)
  assert.equal(store.has('food4love-sid'), false)
  client.heartbeat()
  await flush()
  assert.equal(sent.length, 2, 'nothing is sent after declining')
  delete globalThis.window
  delete globalThis.document
  delete globalThis.fetch
  delete process.env.NEXT_PUBLIC_ANALYTICS_ENABLED
})

test('visitor and session ids are created under a browser-wide lock, because reading back alone does not stop the race', () => {
  const client = read('src/lib/analytics/client.ts')
  assert.ok(client.includes("locks.request('food4love-identity'"))
  // every send goes through the lock; nothing builds a payload (and so creates ids) outside it
  assert.ok(client.includes('function send('))
  const uses = client.split('basePayload()').length - 1
  assert.equal(uses, 2, 'defined once and called once, inside the lock')
  assert.ok(
    !client.includes('...basePayload()'),
    'no send spreads a payload built outside the lock',
  )
  // consent is re-checked once the lock is held, so a withdrawal while waiting sends nothing
  assert.ok(
    client.includes("getConsent() === 'accepted' ? basePayload() : null"),
  )
})

// ================================================================== identifier cleanup and the cumulative counter
test('stored visitor and session ids are deleted whenever analytics is not allowed', async () => {
  const store = new Map([
    ['food4love-analytics-consent-v1', 'accepted'],
    [
      'food4love-vid',
      '{"id":"11111111-1111-4111-8111-111111111111","created":1}',
    ],
    ['food4love-sid', '{"id":"22222222-2222-4222-8222-222222222222"}'],
  ])
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, v),
      removeItem: (k) => store.delete(k),
    },
    dispatchEvent: () => {},
  }
  const gpc = { value: false }
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      get globalPrivacyControl() {
        return gpc.value
      },
    },
    configurable: true,
  })
  const client = await import('../src/lib/analytics/client.ts')

  // switched on and accepted: allowed, ids are kept
  process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = 'true'
  assert.equal(client.getConsent(), 'accepted')
  // Global Privacy Control arrives later: treated as a refusal
  gpc.value = true
  assert.equal(client.getConsent(), 'declined')
  client.clearStoredIdentifiers()
  assert.equal(store.has('food4love-vid'), false)
  assert.equal(store.has('food4love-sid'), false)
  assert.equal(
    store.get('food4love-analytics-consent-v1'),
    'accepted',
    'the visitor choice itself is not rewritten by Global Privacy Control',
  )
  // collection switched off site-wide: also a refusal
  gpc.value = false
  store.set('food4love-vid', '{"id":"x","created":1}')
  process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = 'false'
  assert.equal(client.getConsent(), 'declined')
  // an explicit decline clears them through the same function
  process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = 'true'
  store.set('food4love-vid', '{"id":"x","created":1}')
  store.set('food4love-sid', '{"id":"y"}')
  client.setConsent('declined')
  assert.equal(store.has('food4love-vid') || store.has('food4love-sid'), false)
  delete globalThis.window
  delete process.env.NEXT_PUBLIC_ANALYTICS_ENABLED
})

test('the provider clears ids whenever consent is not "accepted", and the existing withdrawal control is untouched', () => {
  const provider = read('src/components/analytics/AnalyticsProvider.tsx')
  assert.ok(
    provider.includes("if (current !== 'accepted') clearStoredIdentifiers()"),
  )
  const choices = read('src/components/legal/PrivacyChoices.tsx')
  assert.ok(choices.includes("setConsent('declined')"))
  assert.ok(choices.includes("setConsent('accepted')"))
})

test('the cumulative counter: runs in one transaction with the insert, locks per visitor, keeps no identifier, and schedules or changes no deletion', () => {
  const sql = read('supabase-migration-visitor-analytics-lifetime-counter.sql')
  const code = sql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
  assert.match(code, /^begin;/m)
  assert.match(code, /^commit;/m)
  assert.ok(code.includes('pg_advisory_xact_lock(hashtextextended('))
  assert.ok(code.includes('after insert on public.analytics_sessions'))
  assert.ok(
    code.includes(
      'lock table public.analytics_sessions in share row exclusive mode',
    ),
  )
  // no identifier is stored in the new tables
  const tables = code.match(
    /create table if not exists public\.analytics_new_visitors_daily \([\s\S]*?\);/,
  )[0]
  assert.doesNotMatch(tables, /visitor_id|user_id|session_id/)
  // retention is neither scheduled nor changed
  assert.doesNotMatch(
    code,
    /cron\.schedule|purge_old_intelligence_data|delete from|truncate/i,
  )
  // closed to browsers
  for (const t of [
    'analytics_new_visitors_daily',
    'analytics_lifetime_baseline',
  ]) {
    assert.ok(
      code.includes(
        `revoke all on public.${t} from public, anon, authenticated;`,
      ),
      t,
    )
    assert.ok(
      code.includes(`alter table public.${t} enable row level security;`),
      t,
    )
  }
  assert.ok(
    code.includes(
      'revoke all on function public.analytics_count_new_session() from public, anon, authenticated;',
    ),
  )
})

test('visitor stats use the running counter when it is installed, and say where the number comes from', async () => {
  process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = 'true'
  const { getVisitorStats, clearVisitorStatsMemo } =
    await import('../src/lib/admin/intelligence/server/visitorStats.ts')
  const withCounter = (fn, args) => {
    if (fn === 'analytics_visitor_totals')
      return {
        data: [
          {
            total_visits: 5,
            unique_visitors: 3,
            total_page_views: 9,
            first_recorded_at: '2026-11-01T10:00:00Z',
            last_recorded_at: '2026-11-30T09:00:00Z',
            lifetime_visits: 120,
            lifetime_unique_visitors: 70,
            counted_since: '2026-11-20T00:00:00Z',
          },
        ],
        error: null,
      }
    return cannedRpc(fn, args)
  }
  clearVisitorStatsMemo()
  const a = await getVisitorStats(
    fakeAdmin({ rpcImpl: withCounter }),
    resolveRange({ range: '30d' }),
  )
  assert.equal(a.lifetime.source, 'counter')
  assert.equal(
    a.metrics.uniqueVisitors.total,
    70,
    'the big number is the running count, not the 3 still retained',
  )
  assert.equal(a.metrics.visits.total, 120)
  assert.match(a.metrics.uniqueVisitors.note, /since 2026-11-20/)
  clearVisitorStatsMemo()
  const b = await getVisitorStats(
    fakeAdmin({ rpcImpl: cannedRpc }),
    resolveRange({ range: '30d' }),
  )
  assert.equal(b.lifetime.source, 'retained')
  assert.equal(b.metrics.uniqueVisitors.total, 40)
  assert.match(b.metrics.uniqueVisitors.note, /retained history/)
  delete process.env.NEXT_PUBLIC_ANALYTICS_ENABLED
})

// ================================================================== a session is only ever paired with its own visitor
test("an expired or removed visitor id never reuses the old visitor's still-active session", async () => {
  process.env.NEXT_PUBLIC_ANALYTICS_ENABLED = 'true'
  const OLD_VISITOR = '11111111-1111-4111-8111-111111111111'
  const OLD_SESSION = '22222222-2222-4222-8222-222222222222'
  const sessionJson = (visitorId) =>
    JSON.stringify({
      id: OLD_SESSION,
      ...(visitorId ? { visitorId } : {}),
      last: Date.now() - 60_000,
      returning: true,
      referrerHost: null,
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      hasRef: false,
    })
  const run = async (setup) => {
    const store = new Map([['food4love-analytics-consent-v1', 'accepted']])
    setup(store)
    const sent = []
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, v),
        removeItem: (k) => store.delete(k),
      },
      location: { pathname: '/waitlist', search: '' },
      innerWidth: 1280,
      dispatchEvent: () => {},
    }
    globalThis.document = { referrer: '' }
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
    })
    globalThis.fetch = async (_u, init) => {
      sent.push(JSON.parse(init.body))
      return { ok: true }
    }
    const client = await import('../src/lib/analytics/client.ts')
    client.heartbeat()
    client.heartbeat()
    await new Promise((resolve) => setTimeout(resolve, 20))
    return sent
  }

  // 1. the visitor id has expired (396 days old, limit 395) while the session is still active
  let sent = await run((store) => {
    store.set(
      'food4love-vid',
      JSON.stringify({
        id: OLD_VISITOR,
        created: Date.now() - 396 * 24 * 3600 * 1000,
      }),
    )
    store.set('food4love-sid', sessionJson(OLD_VISITOR))
  })
  assert.notEqual(sent[0].visitor_id, OLD_VISITOR, 'a new visitor id is issued')
  assert.notEqual(
    sent[0].session_id,
    OLD_SESSION,
    "the old visitor's session is NOT reused with the new id",
  )
  assert.equal(sent[0].is_returning, false)
  assert.equal(
    sent[1].session_id,
    sent[0].session_id,
    'the new pair is then kept together',
  )
  assert.equal(sent[1].visitor_id, sent[0].visitor_id)

  // 2. only the visitor id was removed (storage partly cleared)
  sent = await run((store) =>
    store.set('food4love-sid', sessionJson(OLD_VISITOR)),
  )
  assert.notEqual(sent[0].session_id, OLD_SESSION)

  // 3. a session saved before this fix (no visitor recorded) cannot be proven to match, so it is not reused
  sent = await run((store) => {
    store.set(
      'food4love-vid',
      JSON.stringify({ id: OLD_VISITOR, created: Date.now() }),
    )
    store.set('food4love-sid', sessionJson(null))
  })
  assert.equal(sent[0].visitor_id, OLD_VISITOR)
  assert.notEqual(sent[0].session_id, OLD_SESSION)

  // 4. the normal case still works: a valid pair continues the same session
  sent = await run((store) => {
    store.set(
      'food4love-vid',
      JSON.stringify({ id: OLD_VISITOR, created: Date.now() }),
    )
    store.set('food4love-sid', sessionJson(OLD_VISITOR))
  })
  assert.equal(sent[0].visitor_id, OLD_VISITOR)
  assert.equal(
    sent[0].session_id,
    OLD_SESSION,
    'a matching visitor + session continues, so a visit is not split',
  )
  assert.equal(sent[1].session_id, OLD_SESSION)

  delete globalThis.window
  delete globalThis.document
  delete globalThis.fetch
  delete process.env.NEXT_PUBLIC_ANALYTICS_ENABLED
})

test('the aggregates migration can be re-run after the counter migration without replacing its 8-column function', () => {
  const sql = read('supabase-migration-visitor-analytics-aggregates.sql')
  assert.ok(
    sql.includes(
      "to_regclass('public.analytics_lifetime_baseline') is not null",
    ),
  )
  // the 5-column totals function is created only inside that guard (as dynamic SQL), never as a bare statement
  const bare = sql
    .split('\n')
    .filter((l) =>
      /^create or replace function public\.analytics_visitor_totals\(\)/.test(
        l,
      ),
    )
  const beforeGuard = sql.slice(0, sql.indexOf('do $totals$'))
  assert.equal(bare.length, 1)
  assert.ok(
    !beforeGuard.includes(
      'create or replace function public.analytics_visitor_totals()',
    ),
  )
  // the other functions keep their original shape and the access rules are unchanged
  for (const fn of [
    'analytics_visitor_stats',
    'analytics_online_now',
    'analytics_visitor_series',
    'analytics_page_view_series',
  ])
    assert.ok(sql.includes(`create or replace function public.${fn}(`), fn)
  assert.ok(
    sql.includes(
      'revoke all on function public.analytics_visitor_totals() from public, anon, authenticated;',
    ),
  )
  assert.ok(
    sql.includes(
      'grant execute on function public.analytics_visitor_totals() to service_role;',
    ),
  )
})
