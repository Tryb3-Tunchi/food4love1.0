// Run with: npm test
// Marketplace integrity and Food Lover / Cook parity: one regression check per confirmed defect
// from the 3 Dec 2026 audit (B1-B11). Pure logic is executed; wiring is checked in the source.
// The database behaviour itself (privileges, the atomic swipe, blocks, unmatch) is exercised in
// the PGlite sandbox: C:/dev/sample-data/food4love-staging/schema-export/marketplace-integrity-sandbox-test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  MARKETPLACE_MESSAGES,
  isMissingFunction,
  isRealMatch,
  recordSwipeReply,
  swipeFailure,
} from '../src/lib/marketplace.ts'
import { actionForExistingPair } from '../src/lib/matchRules.ts'
import { navBadgeFor } from '../src/lib/navBadges.ts'
import { ageGate, mayUseSocialFeatures } from '../src/lib/ageGate.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')
const MATCH = '0f1e2d3c-4b5a-4968-8776-655443322110'

test('four kinds of failure, four recoveries (dismiss only what is truly unavailable)', () => {
  const unavailable = swipeFailure('target_unavailable')
  assert.equal(unavailable.dismissCard, true)
  assert.equal(swipeFailure('blocked').dismissCard, true)
  assert.equal(swipeFailure('age_confirmation_required').dismissCard, false)
  assert.equal(swipeFailure('account_incomplete').dismissCard, false)
  const temporary = swipeFailure(undefined, 'Server down')
  assert.equal(temporary.code, 'temporary')
  assert.equal(temporary.dismissCard, false, 'a retry stays possible')
  // the same failure twice uses the same toast id, so messages replace instead of stacking
  assert.equal(swipeFailure('target_unavailable').toastId, unavailable.toastId)
  // the target's problem never reads like the member's own age check
  assert.doesNotMatch(unavailable.message, /18|confirm/i)
})

test('the database answer maps to honest HTTP replies; no match without a match id', () => {
  assert.deepEqual(
    recordSwipeReply({ status: 'ok', match: true, match_id: MATCH }).body,
    { match: true, match_id: MATCH },
  )
  assert.deepEqual(recordSwipeReply({ status: 'ok', match: true }).body, {
    match: false,
  })
  assert.equal(recordSwipeReply({ status: 'unavailable' }).status, 403)
  assert.equal(
    recordSwipeReply({ status: 'unavailable' }).body.code,
    'target_unavailable',
  )
  assert.equal(recordSwipeReply({ status: 'blocked' }).body.code, 'blocked')
  assert.equal(recordSwipeReply({ status: 'invalid' }).status, 400)
  assert.equal(recordSwipeReply(null).status, 500)
})

test('a celebration needs a real persisted match id', () => {
  assert.equal(isRealMatch({ match: true, match_id: MATCH }), true)
  assert.equal(isRealMatch({ match: true }), false)
  assert.equal(isRealMatch({ match: true, match_id: 'nope' }), false)
  assert.equal(isRealMatch({ match: false, match_id: MATCH }), false)
  assert.equal(isMissingFunction({ code: 'PGRST202' }), true)
  assert.equal(isMissingFunction({ code: '42501' }), false)
})

test('B1 discovery offers only profiles the server would accept', () => {
  const deck = read('src/hooks/useSwipeDeck.ts')
  assert.match(deck, /rpc\(\s*'food4love_matchable_ids'/)
  assert.match(deck, /while \(cooks\.length < DECK_SIZE\)/)
  assert.match(deck, /\.range\(/)
  assert.match(deck, /p_ids: batch\.map\(\(candidate\) => candidate\.id\)/)
  const sql = read('supabase-migration-discovery-demo-eligibility.sql')
  assert.match(
    sql,
    /a\.age_confirmed_at is not null[\s\S]*coalesce\(t\.is_demo, false\) or t\.age_confirmed_at is not null/,
  )
  assert.match(sql, /not coalesce\(a\.is_demo, false\)/)
  assert.match(sql, /not exists \([\s\S]*from public\.member_blocks/)
  assert.match(
    read('supabase-migration-marketplace-integrity.sql'),
    /\(p_ids\)\[1:100\]/,
    'the existing id-only RPC still caps each call at 100 ids',
  )
})

test('discovery pauses profile requests until required adult confirmation is complete', () => {
  const hook = read('src/hooks/useSwipeDeck.ts')
  assert.match(
    hook,
    /mayUseSocialFeatures\(ageGate\(profile\?\.age_confirmed_at\)\)/,
  )
  assert.equal(mayUseSocialFeatures(ageGate(null)), false)
  assert.equal(mayUseSocialFeatures(ageGate('2026-11-14T10:00:00Z')), true)
  assert.equal(mayUseSocialFeatures(ageGate(undefined)), true)
})

test('demo profiles use the normal swipe deck; private demo metadata stays server-side', () => {
  const page = read('src/app/(app)/swipe/page.tsx')
  const hook = read('src/hooks/useSwipeDeck.ts')
  const card = read('src/components/swipe/SwipeCard.tsx')
  assert.doesNotMatch(page, /DiscoveryExamples/)
  assert.equal(
    existsSync(join(root, 'src/components/swipe/DiscoveryExamples.tsx')),
    false,
  )
  assert.equal(
    existsSync(join(root, 'src/app/api/discovery/examples/route.ts')),
    false,
  )
  assert.match(hook, /rpc\(\s*'food4love_matchable_ids'/)
  assert.doesNotMatch(hook, /select\([^)]*is_demo/)
  assert.doesNotMatch(card, /is_demo/)
  assert.doesNotMatch(card, /Lagos, Nigeria/)
})

test('B2 a failed swipe moves past an unavailable card once and never stacks messages', () => {
  const page = read('src/app/(app)/swipe/page.tsx')
  assert.match(
    page,
    /toast\.error\(failure\.message, \{ id: failure\.toastId \}\)/,
  )
  assert.match(
    page,
    /if \(failure\.dismissCard\) setCurrentIndex\(\(prev\) => prev \+ 1\)/,
  )
  assert.match(page, /if \(isRealMatch\(result\)\)/)
})

test('B3 the target being ineligible is reported as target_unavailable, not as the member', () => {
  const route = read('src/app/api/swipes/route.ts')
  assert.match(route, /return refuse\(AGE_REQUIRED_CODE\)/) // the member's own requirement
  assert.match(
    route,
    /!target\.is_demo[\s\S]*adultStates\(admin, \[targetId\]\)\)\.get\(targetId\) === 'required'/,
  )
  assert.equal(MARKETPLACE_MESSAGES.target_unavailable.includes('18'), false)
})

test('B4 the cook sees "Matched!" only for a persisted match', () => {
  const page = read('src/app/(app)/requests/page.tsx')
  assert.match(page, /if \(match\) \{\s*toast\.success\('Matched! Say hi\.'\)/)
  const svc = read('src/services/cookRequests.ts')
  assert.match(svc, /!isRealMatch\(result\)\) return null/)
})

test('B5 likes lists and totals apply the same matching rule', () => {
  const route = read('src/app/api/likes/route.ts')
  assert.match(
    route,
    /const matchable = await matchableIds\(admin, user\.id, otherIds\)/,
  )
  assert.match(
    route,
    /if \(!matchId && !matchable\.has\(otherId\)\) return \[\]/,
  )
  assert.doesNotMatch(route, /total: count \?\? items\.length/)
})

test('B6 members cannot write swipes, matches or blocks directly', () => {
  const sql = read('supabase-migration-marketplace-integrity.sql')
  assert.match(
    sql,
    /revoke insert, update, delete, truncate, references, trigger on public\.swipes from anon, authenticated/,
  )
  assert.match(
    sql,
    /revoke insert, update, delete, truncate, references, trigger on public\.matches from anon, authenticated/,
  )
  assert.match(sql, /drop policy if exists "Own swipes" on public\.swipes/)
  assert.match(
    sql,
    /for select to authenticated using \(auth\.uid\(\) = swiper_id\)/,
  )
  assert.match(
    sql,
    /raise exception 'members can still write swipes, matches or blocks'/,
  )
  assert.equal(
    existsSync(join(root, 'src/hooks/useSwipe.ts')),
    false,
    'the unused direct-write hook is gone',
  )
  // the server functions are never callable by members
  assert.match(
    sql,
    /revoke all on function public\.food4love_record_swipe\(uuid, uuid, text\) from public, anon, authenticated/,
  )
})

test('B7/B11 answered likes stop alerting; demo accounts are never alerted', () => {
  const sql = read('supabase-migration-marketplace-integrity.sql')
  assert.match(
    sql,
    /set read = true\s*where user_id = p_actor and type = 'like'/,
  )
  assert.match(
    sql,
    /if exists \(select 1 from public\.profiles where id = new\.swiped_id and coalesce\(is_demo, false\)\) then/,
  )
})

test('B8 a cook new match shows on the Matches tab', () => {
  assert.equal(navBadgeFor('/matches', 'cook', { newMatches: 2 }), 2)
  const nav = read('src/components/layout/BottomNav.tsx')
  assert.match(
    nav,
    /\{ href: '\/matches', label: 'Matches', icon: Users, badge: 'counted' \}/,
  )
  const counts = read('src/hooks/useNavCounts.ts')
  assert.doesNotMatch(counts, /newMatches: isCook \? 0/)
  assert.match(
    counts,
    /queryKey: \['matches', 'nav-new-matches', userId\],\s*enabled: !!userId,/,
  )
})

test('B9 the original 24-hour match countdown is kept; an unmatch or block is never undone', () => {
  // Founder decision (4 Dec 2026): keep Food4Love's original countdown, wording and placement.
  // It is display-only, as before: nothing new enforces expiry.
  const page = read('src/app/(app)/matches/page.tsx')
  assert.match(
    page,
    /const isExpiringSoon =\s*!isExpired && expiresAt\.getTime\(\) - Date\.now\(\) < 3 \* 60 \* 60 \* 1000/,
  )
  assert.match(
    page,
    /`Expires \$\{formatDistanceToNow\(expiresAt, \{ addSuffix: true \}\)\}`/,
  )
  assert.match(
    page,
    /You have 24 hours to start a conversation before it expires\./,
  )
  // an unmatch or block is never undone by liking again
  assert.equal(actionForExistingPair('unmatched'), 'blocked')
  assert.equal(actionForExistingPair('blocked'), 'blocked')
  const sql = read('supabase-migration-marketplace-integrity.sql')
  assert.match(sql, /if v_status in \('blocked', 'unmatched'\) then/)
})

test('B10 the discovery hook no longer carries the duplicate match event or card skipping', () => {
  const deck = read('src/hooks/useSwipeDeck.ts')
  assert.doesNotMatch(deck, /food4love-match|useMutation|setCurrentIndex/)
})

test('Star sends a superlike (it used to send an ordinary like)', () => {
  const page = read('src/app/(app)/swipe/page.tsx')
  assert.match(page, /onSuperlike=\{\(\) => handleSwipe\('superlike'\)\}/)
})

test('like, match and swipe are one transaction on the server', () => {
  const route = read('src/app/api/swipes/route.ts')
  assert.match(route, /admin\.rpc\('food4love_record_swipe'/)
  const sql = read('supabase-migration-marketplace-integrity.sql')
  // the per-pair transaction lock: taken in the atomic function through the shared helper
  assert.match(sql, /select pg_advisory_xact_lock\(hashtextextended\(/)
  const fn = sql.slice(sql.indexOf('function public.food4love_record_swipe'))
  assert.match(
    fn.slice(0, fn.indexOf('$$;')),
    /perform public\.food4love_lock_pair\(p_actor, p_target\)/,
  )
})

test('blocking and unmatching are enforced on the server and reachable for both roles', () => {
  const blocks = read('src/app/api/blocks/route.ts')
  assert.match(blocks, /rpc\(\s*'food4love_block_member'/)
  const unmatchRoute = read('src/app/api/matches/[id]/unmatch/route.ts')
  assert.match(unmatchRoute, /rpc\('food4love_end_match'/)
  const chat = read('src/app/(app)/chat/[matchId]/page.tsx')
  assert.match(chat, /<ConversationSafetyMenu/)
  assert.match(chat, /This conversation has ended/)
  assert.match(read('src/app/cook/[id]/page.tsx'), /<BlockMemberButton/)
  assert.match(read('src/app/(app)/member/[id]/page.tsx'), /<BlockMemberButton/)
  assert.match(
    read('src/app/(app)/settings/page.tsx'),
    /<BlockedMembersCard \/>/,
  )
  // bookings are never cancelled by a block or an unmatch
  const sql = read('supabase-migration-marketplace-integrity.sql')
  const body = sql.replace(/--.*$/gm, '')
  assert.doesNotMatch(body, /bookings|payments|wallet/i)
})

test('a booking answer never posts into an ended conversation (staging defect, 2026-12-04)', () => {
  const route = read('src/app/api/bookings/route.ts')
  const at = route.indexOf("admin.from('messages').insert")
  assert.ok(at > 0, 'booking route still posts the decline/alternative message')
  const before = route.slice(Math.max(0, at - 900), at)
  // the match is re-read and anything other than an active match drops the message
  assert.match(before, /\.from\('matches'\)[\s\S]*\.select\('status'\)/)
  assert.match(before, /status !== 'matched'\) content = null/)
})

test('an admin re-match never overrides a member block, and ended details stay truthful', () => {
  const route = read('src/app/api/admin/matches/route.ts')
  // the pair is checked against member_blocks (either direction) before any insert or reopen
  assert.match(route, /\.from\('member_blocks'\)/)
  assert.ok(
    route.indexOf("from('member_blocks')") < route.indexOf("plan === 'reopen'"),
    'block check runs before the reopen',
  )
  assert.match(route, /else if \(blocked\) \{/)
  // reopening clears the previous ending; a moderation end records who, when and why
  assert.match(
    route,
    /status: 'matched',[\s\S]{0,80}ended_at: null,\s*ended_by: null,\s*end_reason: null/,
  )
  assert.match(
    route,
    /status: 'blocked',\s*ended_at: [^,]+,\s*ended_by: actor\.id,\s*end_reason: 'moderation'/,
  )
})

test('a block closes the member profile page from old links, both directions', () => {
  const page = read('src/app/(app)/member/[id]/page.tsx')
  assert.match(page, /\.from\('member_blocks'\)/)
  assert.match(
    page,
    /blocker_id\.eq\.\$\{user\.id\},blocked_id\.eq\.\$\{member\.id\}/,
  )
  assert.match(
    page,
    /blocker_id\.eq\.\$\{member\.id\},blocked_id\.eq\.\$\{user\.id\}/,
  )
  assert.match(
    page,
    /if \(\(blockResult\.data \?\? \[\]\)\.length > 0\) notFound\(\)/,
  )
})

test('blocks and ended matches are enforced in the database, independent of the app version', () => {
  const sql = read('supabase-migration-marketplace-integrity.sql').replace(
    /--.*$/gm,
    '',
  )
  // the three rules exist as triggers on the tables every writer uses (triggers also bind the service role)
  for (const [table, trigger] of [
    ['swipes', 'food4love_swipes_enforce_block'],
    ['matches', 'food4love_matches_enforce_block'],
    ['messages', 'food4love_messages_enforce_active_match'],
  ])
    assert.match(
      sql,
      new RegExp(
        `create trigger ${trigger}\\s+before insert[^;]*on public\\.${table}`,
      ),
    )
  // a message needs an active match, read under a row lock so a concurrent block is waited for
  assert.match(
    sql,
    /from public\.matches m where m\.id = new\.match_id for share/,
  )
  // likes check blocks only AFTER taking the per-pair lock, and blocking takes the same lock
  const swipe = sql.slice(sql.indexOf('function public.food4love_record_swipe'))
  assert.ok(
    swipe.indexOf('food4love_lock_pair') <
      swipe.indexOf('food4love_blocked_between'),
  )
  const block = sql.slice(sql.indexOf('function public.food4love_block_member'))
  assert.ok(
    block.indexOf('food4love_lock_pair') <
      block.indexOf('insert into public.member_blocks'),
  )
  // block lookups stay server-only (they would reveal who blocked whom)
  assert.match(
    sql,
    /revoke all on function public\.food4love_blocked_between\(uuid, uuid\) from public, anon, authenticated/,
  )
  // the self-check refuses to commit unless all three rules are active
  assert.match(
    sql,
    /the database-level block and ended-match rules are not all active/,
  )
})
