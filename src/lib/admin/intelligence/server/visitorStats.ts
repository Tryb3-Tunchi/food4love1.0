import 'server-only'
import {
  bucketStepMs,
  resolveRange,
  type ResolvedRange,
} from '@/lib/admin/intelligence/dateRange'
import {
  bucketCounts,
  okMetric,
  unavailable,
  type Metric,
  type Point,
} from '@/lib/admin/intelligence/series'
import {
  ONLINE_WINDOW_SECONDS_DEFAULT,
  collectionState,
  type CollectionState,
} from '@/lib/admin/intelligence/visitorMath'
import { TtlCache } from '@/lib/admin/intelligence/statsCache'
import { headCount, type Admin } from '@/lib/admin/intelligence/server/core'

// Visitor figures computed IN THE DATABASE (supabase-migration-visitor-analytics-aggregates.sql), so they
// stay exact however many visits are recorded, instead of counting up to 20,000-40,000 downloaded rows.
// The rules are written down in visitorMath.ts. Every function here is cheap enough to be polled.

type Row = Record<string, number | string | null>
type RpcResult =
  { ok: true; rows: Row[] } | { ok: false; missing: boolean; code: string }

async function rpc(
  admin: Admin,
  fn: string,
  args: Record<string, unknown>,
): Promise<RpcResult> {
  const { data, error } = await admin.rpc(fn, args)
  if (error) {
    const code = String(error.code ?? '')
    // "function does not exist": the migration has not been applied to this database yet.
    const missing = ['PGRST202', '42883', 'PGRST205', '42P01'].includes(code)
    return { ok: false, missing, code }
  }
  const rows = Array.isArray(data) ? data : data ? [data] : []
  return { ok: true, rows: rows as Row[] }
}

const num = (value: unknown) => {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

interface PeriodStats {
  visits: number
  unique: number
  firstTime: number
  returning: number
  signedIn: number
  pageViews: number
}

async function periodStats(
  admin: Admin,
  from: string,
  to: string,
): Promise<PeriodStats | RpcFailure> {
  const r = await rpc(admin, 'analytics_visitor_stats', {
    p_from: from,
    p_to: to,
  })
  if (!r.ok) return fail(r)
  const row = r.rows[0] ?? {}
  return {
    visits: num(row.visits),
    unique: num(row.unique_visitors),
    firstTime: num(row.first_time_visitors),
    returning: num(row.returning_visitors),
    signedIn: num(row.signed_in_visitors),
    pageViews: num(row.page_views),
  }
}

interface RpcFailure {
  failed: true
  missing: boolean
}
const fail = (r: { ok: false; missing: boolean }): RpcFailure => ({
  failed: true,
  missing: r.missing,
})
const isFail = <T extends object>(v: T | RpcFailure): v is RpcFailure =>
  'failed' in v

interface Totals {
  visits: number
  unique: number
  pageViews: number
  firstRecordedAt: string | null
  lastRecordedAt: string | null
  // 'counter' = running totals that survive the retention purge (supabase-migration-visitor-analytics-lifetime-counter.sql);
  // 'retained' = what the retained history still holds (the counter is not installed)
  source: 'counter' | 'retained'
  countedSince: string | null
}

// The lifetime figures scan the whole table, so requests that arrive together (the dashboard, the visitors page and
// the live page can all ask at once) share one answer for 10 seconds per server instance. It is deliberately short:
// a longer memory made the lifetime visit total lag behind the other cards, which looked like a counting error.
const totalsMemo = new TtlCache<Totals>(10_000, 4)

// (tests, and a manual refresh of the dashboard after a migration, start from a clean memory)
export function clearVisitorStatsMemo() {
  totalsMemo.clear()
}

async function lifetimeTotals(admin: Admin): Promise<Totals | RpcFailure> {
  const hit = totalsMemo.get('totals')
  if (hit) return hit
  const r = await rpc(admin, 'analytics_visitor_totals', {})
  if (!r.ok) return fail(r)
  const row = r.rows[0] ?? {}
  const counted =
    row.lifetime_unique_visitors !== undefined &&
    row.lifetime_unique_visitors !== null
  const totals: Totals = {
    visits: counted ? num(row.lifetime_visits) : num(row.total_visits),
    unique: counted
      ? num(row.lifetime_unique_visitors)
      : num(row.unique_visitors),
    pageViews: num(row.total_page_views),
    firstRecordedAt: (row.first_recorded_at as string | null) ?? null,
    lastRecordedAt: (row.last_recorded_at as string | null) ?? null,
    source: counted ? 'counter' : 'retained',
    countedSince: counted
      ? ((row.counted_since as string | null) ?? null)
      : null,
  }
  totalsMemo.set('totals', totals)
  return totals
}

// Visitors on the site right now (anonymous and registered), and registered members separately.
export async function getOnlineNow(admin: Admin) {
  const [visitors, members] = await Promise.all([
    rpc(admin, 'analytics_online_now', {
      p_window_seconds: ONLINE_WINDOW_SECONDS_DEFAULT,
    }),
    headCount(admin, 'user_presence', {
      from: new Date(
        Date.now() - ONLINE_WINDOW_SECONDS_DEFAULT * 1000,
      ).toISOString(),
      column: 'last_seen_at',
    }).catch(() => null),
  ])
  if (!visitors.ok) return null
  const row = visitors.rows[0] ?? {}
  const total = num(row.visitors_online)
  const signedIn = num(row.signed_in_online)
  return {
    windowSeconds: ONLINE_WINDOW_SECONDS_DEFAULT,
    visitors: total,
    signedInVisitors: signedIn,
    anonymousVisitors: Math.max(0, total - signedIn),
    members, // user_presence: signed-in members whose open tab checked in; null if unreadable
  }
}

async function seriesFor(
  admin: Admin,
  range: ResolvedRange,
): Promise<{ visits: Point[]; unique: Point[]; pageViews: Point[] } | null> {
  const step = Math.round(bucketStepMs(range.bucket) / 1000)
  const [visits, views] = await Promise.all([
    rpc(admin, 'analytics_visitor_series', {
      p_from: range.from,
      p_to: range.to,
      p_step_seconds: step,
    }),
    rpc(admin, 'analytics_page_view_series', {
      p_from: range.from,
      p_to: range.to,
      p_step_seconds: step,
    }),
  ])
  if (!visits.ok || !views.ok) return null
  const fill = (rows: Row[], column: string) => {
    const points = bucketCounts([], range)
    for (const row of rows) {
      const i = num(row.bucket_index)
      if (i >= 0 && i < points.length) points[i].v = num(row[column])
    }
    return points
  }
  return {
    visits: fill(visits.rows, 'visits'),
    unique: fill(visits.rows, 'unique_visitors'),
    pageViews: fill(views.rows, 'page_views'),
  }
}

export type VisitorStats =
  | {
      available: true
      collection: {
        state: CollectionState
        enabled: boolean
        firstRecordedAt: string | null
        lastRecordedAt: string | null
      }
      range: ResolvedRange
      metrics: Record<string, Metric>
      online: NonNullable<Awaited<ReturnType<typeof getOnlineNow>>>
      lifetime: Totals
      measurement: string
      generatedAt: string
    }
  | {
      available: false
      // 'missing' = the migration is not applied; 'error' = the database could not be read
      cause: 'missing' | 'error'
      collection: { state: CollectionState; enabled: boolean }
      reason: string
    }

const MEASUREMENT =
  'A visitor is one browser (a random ID), not one person: clearing browser data, or using another browser or device, counts again. A visit is one session (it restarts after 30 idle minutes). First-time visitors are those whose first recorded visit falls inside the period; returning visitors had visited before it. Only people who accepted the privacy banner are counted.'

export async function getVisitorStats(
  admin: Admin,
  range: ResolvedRange,
  nowMs: number = Date.now(),
): Promise<VisitorStats> {
  const enabled = process.env.NEXT_PUBLIC_ANALYTICS_ENABLED === 'true'
  const today = resolveRange({ range: 'today' }, nowMs)
  const week = resolveRange({ range: '7d' }, nowMs)
  const month = resolveRange({ range: '30d' }, nowMs)

  // One query per distinct window, however many cards use it.
  const memo = new Map<string, Promise<PeriodStats | RpcFailure>>()
  const stats = (from: string, to: string) => {
    const key = `${from}|${to}`
    if (!memo.has(key)) memo.set(key, periodStats(admin, from, to))
    return memo.get(key) as Promise<PeriodStats | RpcFailure>
  }

  const [cur, prev, t, w, m, totals, online, series, tPrev, wPrev, mPrev] =
    await Promise.all([
      stats(range.from, range.to),
      stats(range.prevFrom, range.prevTo),
      stats(today.from, today.to),
      stats(week.from, week.to),
      stats(month.from, month.to),
      lifetimeTotals(admin),
      getOnlineNow(admin),
      seriesFor(admin, range),
      stats(today.prevFrom, today.prevTo),
      stats(week.prevFrom, week.prevTo),
      stats(month.prevFrom, month.prevTo),
    ])

  const failed = [cur, prev, t, w, m, totals, tPrev, wPrev, mPrev].find((x) =>
    isFail(x as object),
  ) as RpcFailure | undefined
  if (failed || !online || !series) {
    const missing = failed ? failed.missing : false
    return {
      available: false,
      cause: missing ? 'missing' : 'error',
      collection: {
        state: collectionState({
          enabled,
          readFailed: true,
          totalRecordedVisits: null,
        }),
        enabled,
      },
      reason: missing
        ? 'The visitor statistics functions are not installed in this database yet (supabase-migration-visitor-analytics-aggregates.sql). Earlier row-based figures are shown instead.'
        : 'The visitor statistics could not be read right now.',
    }
  }

  const c = cur as PeriodStats
  const p = prev as PeriodStats
  const life = totals as Totals
  const ok = (
    value: number,
    previous: number | null,
    points: Point[] = [],
    note?: string,
    total?: number,
  ): Metric => okMetric(value, previous, points, note, total)

  const metrics: Record<string, Metric> = {
    visits: ok(
      c.visits,
      p.visits,
      series.visits,
      life.source === 'counter'
        ? 'All recorded visits, including returning visitors. The big number is every visit counted since the counters were installed.'
        : 'All recorded visits, including returning visitors.',
      life.visits,
    ),
    uniqueVisitors: ok(
      c.unique,
      p.unique,
      series.unique,
      life.source === 'counter'
        ? `Distinct browsers. The big number is every browser recorded since ${(life.countedSince ?? '').slice(0, 10)}, kept as a running count that survives data clean-up.`
        : 'Distinct browsers. The big number is every browser still in the retained history.',
      life.unique,
    ),
    firstTime: ok(
      c.firstTime,
      p.firstTime,
      [],
      'First visit inside the period.',
    ),
    returning: ok(
      c.returning,
      p.returning,
      [],
      'Had visited before the period began.',
    ),
    visitorsToday: ok((t as PeriodStats).unique, (tPrev as PeriodStats).unique),
    visitorsWeek: ok((w as PeriodStats).unique, (wPrev as PeriodStats).unique),
    visitorsMonth: ok((m as PeriodStats).unique, (mPrev as PeriodStats).unique),
    pageViews: ok(
      c.pageViews,
      p.pageViews,
      series.pageViews,
      undefined,
      life.pageViews,
    ),
    onlineNow: ok(
      online.visitors,
      null,
      [],
      `Visitors (anonymous and signed in) active in the last ${online.windowSeconds / 60} minutes. ${online.anonymousVisitors} anonymous, ${online.signedInVisitors} signed in.`,
    ),
    membersOnline:
      online.members === null
        ? unavailable('Member presence could not be read right now.')
        : ok(
            online.members,
            null,
            [],
            'Registered members whose open tab checked in during the last 2 minutes.',
          ),
  }

  return {
    available: true,
    collection: {
      state: collectionState({
        enabled,
        readFailed: false,
        totalRecordedVisits: life.visits,
      }),
      enabled,
      firstRecordedAt: life.firstRecordedAt,
      lastRecordedAt: life.lastRecordedAt,
    },
    range,
    metrics,
    online,
    lifetime: life,
    measurement: MEASUREMENT,
    generatedAt: new Date(nowMs).toISOString(),
  }
}
