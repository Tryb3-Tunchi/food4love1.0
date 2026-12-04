import { createHash } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { actionForExistingPair } from '@/lib/matchRules'
import { adultStates } from '@/lib/adultCheck'
import { AGE_REQUIRED_CODE } from '@/lib/ageGate'
import {
  MARKETPLACE_MESSAGES,
  isMissingFunction,
  recordSwipeReply,
} from '@/lib/marketplace'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const swipeSchema = z.object({
  target_id: z.string().uuid(),
  action: z.enum(['like', 'pass', 'superlike']),
})

type Admin = ReturnType<typeof createAdminClient>

const refuse = (code: keyof typeof MARKETPLACE_MESSAGES, status = 403) =>
  NextResponse.json({ error: MARKETPLACE_MESSAGES[code], code }, { status })

// Like / pass / superlike. The decision is made on the server only (members cannot write swipes
// or matches directly). Order of checks:
//   1. the SIGNED-IN member's own requirements (account set up, adult confirmed): they must act;
//   2. food4love_record_swipe: the one matching rule for the target (eligible, not blocked), the
//      swipe, the mutual check and the match, in ONE database transaction. A failure saves
//      nothing, so a like is never reported as saved when it was not, and a match never exists
//      without both likes.
export async function POST(request: NextRequest) {
  const session = await createClient()
  const {
    data: { user },
  } = await session.auth.getUser()
  if (!user)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const parsed = swipeSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success || parsed.data.target_id === user.id) {
    return NextResponse.json({ error: 'Invalid swipe' }, { status: 400 })
  }
  const { target_id: targetId, action } = parsed.data

  try {
    const admin = createAdminClient()
    const { data: actor, error: actorError } = await admin
      .from('profiles')
      .select('id, role, suspended, onboarding_complete')
      .eq('id', user.id)
      .maybeSingle()
    if (actorError) return refuse('temporary', 500)
    if (!actor || actor.suspended || !actor.onboarding_complete)
      return refuse('account_incomplete')
    if ((await adultStates(admin, [user.id])).get(user.id) === 'required')
      return refuse(AGE_REQUIRED_CODE)

    const { data, error } = await admin.rpc('food4love_record_swipe', {
      p_actor: user.id,
      p_target: targetId,
      p_action: action,
    })
    if (error && isMissingFunction(error))
      return legacySwipe(admin, user.id, actor.role, targetId, action)
    if (error) return refuse('temporary', 500)
    const reply = recordSwipeReply(data)
    return NextResponse.json(reply.body, { status: reply.status })
  } catch {
    return refuse('temporary', 500)
  }
}

// ---------------------------------------------------------------------------------------------
// Used ONLY while supabase-migration-marketplace-integrity.sql is not applied (the database
// function is missing). Same outcomes as before, plus: demo profiles are not matchable, and the
// target's problems are reported as target_unavailable (never as the member's own age check).
function stableMatchId(userIds: string[]) {
  const digest = createHash('sha256').update(userIds.sort().join(':')).digest()
  const bytes = Buffer.from(digest.subarray(0, 16))
  bytes[6] = (bytes[6] & 0x0f) | 0x50
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const value = bytes.toString('hex')
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`
}

async function legacySwipe(
  admin: Admin,
  actorId: string,
  actorRole: string | null,
  targetId: string,
  action: 'like' | 'pass' | 'superlike',
) {
  const { data: target, error: targetError } = await admin
    .from('profiles')
    .select('id, role, suspended, onboarding_complete, is_demo')
    .eq('id', targetId)
    .maybeSingle()
  if (targetError) return refuse('temporary', 500)
  if (
    !target ||
    target.suspended ||
    !target.onboarding_complete ||
    target.is_demo ||
    target.role === actorRole
  )
    return refuse('target_unavailable')
  if ((await adultStates(admin, [targetId])).get(targetId) === 'required')
    return refuse('target_unavailable')

  const { error: swipeError } = await admin
    .from('swipes')
    .upsert(
      { swiper_id: actorId, swiped_id: targetId, action },
      { onConflict: 'swiper_id,swiped_id' },
    )
  if (swipeError) return refuse('temporary', 500)
  if (action === 'pass') return NextResponse.json({ match: false })

  const { data: reverseSwipe, error: reverseError } = await admin
    .from('swipes')
    .select('action')
    .eq('swiper_id', targetId)
    .eq('swiped_id', actorId)
    .maybeSingle()
  if (reverseError) return refuse('temporary', 500)
  if (!reverseSwipe || !['like', 'superlike'].includes(reverseSwipe.action))
    return NextResponse.json({ match: false })

  const pairFilter = `and(user1_id.eq.${actorId},user2_id.eq.${targetId}),and(user1_id.eq.${targetId},user2_id.eq.${actorId})`
  const { data: rows, error: rowsError } = await admin
    .from('matches')
    .select('id, status')
    .or(pairFilter)
    .order('created_at', { ascending: true })
    .limit(1)
  if (rowsError) return refuse('temporary', 500)
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
  const previous = rows?.[0]
  if (previous) {
    const next = actionForExistingPair(previous.status)
    if (next === 'already_matched')
      return NextResponse.json({ match: true, match_id: previous.id })
    if (next === 'blocked') return NextResponse.json({ match: false })
    const { error: reopenError } = await admin
      .from('matches')
      .update({ status: 'matched', expires_at: expiresAt })
      .eq('id', previous.id)
      .in('status', ['expired', 'pending'])
    if (reopenError) return refuse('temporary', 500)
    return NextResponse.json({ match: true, match_id: previous.id })
  }

  const pair = [actorId, targetId].sort()
  const matchId = stableMatchId(pair)
  const { error: matchError } = await admin.from('matches').insert({
    id: matchId,
    user1_id: pair[0],
    user2_id: pair[1],
    status: 'matched',
    expires_at: expiresAt,
  })
  // a concurrent like created it first: report the persisted row, never a phantom id
  if (matchError && matchError.code === '23505') {
    const { data: again } = await admin
      .from('matches')
      .select('id, status')
      .or(pairFilter)
      .eq('status', 'matched')
      .limit(1)
    return again?.[0]
      ? NextResponse.json({ match: true, match_id: again[0].id })
      : refuse('temporary', 500)
  }
  if (matchError) return refuse('temporary', 500)
  return NextResponse.json({ match: true, match_id: matchId })
}
