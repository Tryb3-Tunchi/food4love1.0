// Pure module with NO imports so it can be unit-tested with node --test.
//
// MEASUREMENT RULES for the visitor statistics (the database functions in
// supabase-migration-visitor-analytics-aggregates.sql implement exactly these,
// and tests/visitor-analytics.test.mjs checks both against the same data):
//
//  * Visitor ........ one random id per browser (localStorage, up to 395 days). It is NOT a person:
//                     clearing browser data, a second browser or a second device is a second visitor.
//  * Visit .......... one analytics session (a visitor id + a session id, which restarts after 30 idle
//                     minutes). Several tabs of one browser share the session, so they are one visit.
//                     A visit belongs to the period in which it STARTED.
//  * Unique visitors  distinct visitor ids ACTIVE in the period: a visit that started in it, or one that
//                     began earlier and was still checking in during it (so 23:50 -> 00:10 counts on both
//                     Lagos days; a visit is still counted once, on the day it started).
//  * First-time ..... a visitor in the period whose first recorded visit started inside the period.
//  * Returning ...... a visitor in the period whose first recorded visit started BEFORE the period.
//                     (first-time + returning = unique visitors, always; nobody is in both.)
//  * Online now ..... distinct visitors with a heartbeat or event in the last 2 minutes.
//  * Page views ..... "page_view" events recorded in the period.
//  * Only people who pressed Accept (and send no Global Privacy Control) are ever recorded.
//
// "First recorded visit" is read from the retained sessions. A visitor id lives at most 395 days and the
// retention function keeps 400, so a live id's first visit is always still there.

export interface VisitorSession {
  visitor_id: string
  started_at: string | number
  last_seen_at: string | number
  user_id: string | null
}

export interface VisitorPeriodStats {
  visits: number
  uniqueVisitors: number
  firstTimeVisitors: number
  returningVisitors: number
  signedInVisitors: number
}

const ms = (value: string | number) =>
  typeof value === 'number' ? value : Date.parse(value)

// Reference implementation. Used by the tests to check the database functions, and nowhere on the hot path.
export function computeVisitorStats(
  sessions: VisitorSession[],
  from: string | number,
  to: string | number,
): VisitorPeriodStats {
  const fromMs = ms(from)
  const toMs = ms(to)
  const firstSeen = new Map<string, number>()
  for (const s of sessions) {
    const t = ms(s.started_at)
    const known = firstSeen.get(s.visitor_id)
    if (known === undefined || t < known) firstSeen.set(s.visitor_id, t)
  }
  const inPeriod = new Map<string, { signedIn: boolean }>()
  let visits = 0
  for (const s of sessions) {
    const t = ms(s.started_at)
    // active in the period: started before it ends AND last checked in after it begins
    if (t >= toMs || ms(s.last_seen_at) < fromMs) continue
    if (t >= fromMs) visits += 1
    const entry = inPeriod.get(s.visitor_id) ?? { signedIn: false }
    if (s.user_id) entry.signedIn = true
    inPeriod.set(s.visitor_id, entry)
  }
  let firstTime = 0
  let returning = 0
  let signedIn = 0
  inPeriod.forEach((info, id) => {
    if ((firstSeen.get(id) as number) >= fromMs) firstTime += 1
    else returning += 1
    if (info.signedIn) signedIn += 1
  })
  return {
    visits,
    uniqueVisitors: inPeriod.size,
    firstTimeVisitors: firstTime,
    returningVisitors: returning,
    signedInVisitors: signedIn,
  }
}

export const ONLINE_WINDOW_SECONDS_DEFAULT = 120

export function computeOnline(
  sessions: VisitorSession[],
  nowMs: number,
  windowSeconds: number = ONLINE_WINDOW_SECONDS_DEFAULT,
): { visitorsOnline: number; signedInOnline: number } {
  const since = nowMs - windowSeconds * 1000
  const online = new Set<string>()
  const signedIn = new Set<string>()
  for (const s of sessions) {
    if (ms(s.last_seen_at) < since) continue
    online.add(s.visitor_id)
    if (s.user_id) signedIn.add(s.visitor_id)
  }
  return { visitorsOnline: online.size, signedInOnline: signedIn.size }
}

// ------------------------------------------------------------- collection state
// The dashboard must never show a zero when the truth is "not collecting" or "cannot read".
export type CollectionState =
  | 'disabled' // the switch is off: nothing is recorded, zero means nothing
  | 'unavailable' // the switch is on, but the database could not be read or the migration is missing
  | 'no_visitors_yet' // collecting, and no consenting visitor has been recorded yet
  | 'working' // collecting, and visits have been recorded

export function collectionState(input: {
  enabled: boolean
  readFailed: boolean
  totalRecordedVisits: number | null
}): CollectionState {
  if (!input.enabled) return 'disabled'
  if (input.readFailed || input.totalRecordedVisits === null)
    return 'unavailable'
  return input.totalRecordedVisits > 0 ? 'working' : 'no_visitors_yet'
}

export const COLLECTION_COPY: Record<
  CollectionState,
  { title: string; body: string; tone: 'warn' | 'bad' | 'info' | 'ok' }
> = {
  disabled: {
    title: 'Visitor collection is switched off',
    body: 'Nothing is being recorded, so the numbers below are not "zero visitors". Collection starts only after the privacy and cookie policies are published and the analytics switch is turned on.',
    tone: 'warn',
  },
  unavailable: {
    title: 'Visitor figures cannot be read right now',
    body: 'Collection is switched on, but the database could not be read. This is a fault, not zero visitors. Any figures shown below come from an older, approximate calculation or may be out of date.',
    tone: 'bad',
  },
  no_visitors_yet: {
    title: 'Collection is on; no visitor has been recorded yet',
    body: 'Only people who press Accept on the privacy banner are counted. Zero here means nobody has accepted yet.',
    tone: 'info',
  },
  working: {
    title: 'Visitor collection is working',
    body: 'Only people who accepted the privacy banner are counted, so these are real but conservative numbers.',
    tone: 'ok',
  },
}
