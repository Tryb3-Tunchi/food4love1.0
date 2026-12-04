import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { adultStates } from '@/lib/adultCheck'
import { matchableIds } from '@/lib/marketplaceServer'
import { AGE_REQUIRED_CODE, AGE_REQUIRED_MESSAGE } from '@/lib/ageGate'

// Browsers may only read their OWN swipes (row-level security), so "who liked me"
// can only be answered here, on the server, for the signed-in member and nobody else.
// Only a few safe profile fields are returned; never email, exact location or KYC data.

const querySchema = z.object({
  type: z.enum(['received', 'sent']),
  limit: z.coerce.number().int().min(1).max(50).default(30),
  before: z.string().datetime({ offset: true }).optional(),
})

const PERSON_FIELDS =
  'id, full_name, avatar_url, role, is_verified, bio, suspended'
type Person = {
  id: string
  full_name: string | null
  avatar_url: string | null
  role: string | null
  is_verified: boolean | null
  bio: string | null
  suspended: boolean | null
}

export async function GET(request: NextRequest) {
  const session = await createClient()
  const {
    data: { user },
  } = await session.auth.getUser()
  if (!user)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const parsed = querySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  )
  if (!parsed.success)
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  const { type, limit, before } = parsed.data

  try {
    const admin = createAdminClient()
    if ((await adultStates(admin, [user.id])).get(user.id) === 'required') {
      return NextResponse.json(
        { error: AGE_REQUIRED_MESSAGE, code: AGE_REQUIRED_CODE },
        { status: 403 },
      )
    }
    const mine = type === 'received' ? 'swiped_id' : 'swiper_id'
    const theirs = type === 'received' ? 'swiper_id' : 'swiped_id'

    let query = admin
      .from('swipes')
      .select('swiper_id, swiped_id, action, created_at', { count: 'exact' })
      .eq(mine, user.id)
      .in('action', ['like', 'superlike'])
      .order('created_at', { ascending: false })
      .limit(limit)
    if (before) query = query.lt('created_at', before)
    const { data: swipes, error, count } = await query
    if (error)
      return NextResponse.json(
        { error: 'Could not load likes' },
        { status: 500 },
      )

    const rows = swipes ?? []
    const otherIds = rows.map(
      (row) => row[theirs as keyof typeof row] as string,
    )
    if (otherIds.length === 0) {
      return NextResponse.json({ items: [], total: count ?? 0, next: null })
    }

    const [people, matches, answers] = await Promise.all([
      admin
        .from('profiles')
        .select(PERSON_FIELDS)
        .in('id', otherIds)
        // suspended is nullable in the database: only an explicit true hides someone
        .or('suspended.is.null,suspended.eq.false')
        .eq('onboarding_complete', true),
      admin
        .from('matches')
        .select('id, user1_id, user2_id, created_at')
        .eq('status', 'matched')
        .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`)
        .limit(1000),
      // What I did about the people who liked me (like back / pass).
      type === 'received'
        ? admin
            .from('swipes')
            .select('swiped_id, action')
            .eq('swiper_id', user.id)
            .in('swiped_id', otherIds)
        : Promise.resolve({ data: [], error: null }),
    ])
    if (people.error || matches.error || answers.error)
      return NextResponse.json(
        { error: 'Could not load likes' },
        { status: 500 },
      )

    const otherSet = new Set(otherIds)
    const personById = new Map<string, Person>(
      ((people.data ?? []) as Person[]).map((p) => [p.id, p]),
    )
    const matchByPerson = new Map<string, string>()
    for (const m of matches.data ?? []) {
      const other = m.user1_id === user.id ? m.user2_id : m.user1_id
      if (otherSet.has(other) && !matchByPerson.has(other))
        matchByPerson.set(other, m.id)
    }
    const myAnswer = new Map<string, string>(
      (answers.data ?? []).map((a: { swiped_id: string; action: string }) => [
        a.swiped_id,
        a.action,
      ]),
    )

    // The same matching rule as likes and matches (database function): someone who cannot be
    // matched right now (demo, not adult-confirmed, blocked...) is never offered as an action.
    // An existing match stays visible: it is a real, persisted relationship.
    const matchable = await matchableIds(admin, user.id, otherIds)

    const items = rows.flatMap((row) => {
      const otherId = row[theirs as keyof typeof row] as string
      const person = personById.get(otherId)
      if (!person || person.suspended) return [] // suspended, unfinished or deleted: never shown
      const matchId = matchByPerson.get(otherId) ?? null
      if (!matchId && !matchable.has(otherId)) return [] // not actionable: never shown
      const answer = myAnswer.get(otherId)
      const state = matchId
        ? 'matched'
        : type === 'received'
          ? answer === undefined
            ? 'pending'
            : answer === 'pass'
              ? 'passed'
              : 'answered'
          : 'waiting'
      return [
        {
          created_at: row.created_at as string,
          superlike: row.action === 'superlike',
          state,
          match_id: matchId,
          // explicit fields only: nothing else from the profile row is ever returned
          person: {
            id: person.id,
            full_name: person.full_name,
            avatar_url: person.avatar_url,
            role: person.role,
            is_verified: person.is_verified,
            bio: person.bio,
          },
        },
      ]
    })

    // The total must agree with the list: count after the same filters (first page only; later
    // pages repeat it). Before, it counted raw swipes, including people never shown.
    let total = items.length
    if (rows.length === limit || before) {
      const { data: allRows } = await admin
        .from('swipes')
        .select(`${theirs}`)
        .eq(mine, user.id)
        .in('action', ['like', 'superlike'])
        .limit(1000)
      const everyone = Array.from(
        new Set(
          ((allRows ?? []) as unknown as Record<string, string>[]).map(
            (r) => r[theirs],
          ),
        ),
      )
      const [visible, stillMatchable] = await Promise.all([
        admin
          .from('profiles')
          .select('id')
          .in('id', everyone)
          .or('suspended.is.null,suspended.eq.false')
          .eq('onboarding_complete', true),
        matchableIds(admin, user.id, everyone),
      ])
      const matchedPeople = new Set<string>()
      for (const m of matches.data ?? [])
        matchedPeople.add(m.user1_id === user.id ? m.user2_id : m.user1_id)
      total = (visible.data ?? []).filter(
        (p) => matchedPeople.has(p.id) || stillMatchable.has(p.id),
      ).length
    }
    void count

    const last = rows[rows.length - 1]
    return NextResponse.json({
      items,
      total,
      next: rows.length === limit ? (last.created_at as string) : null,
    })
  } catch {
    return NextResponse.json({ error: 'Could not load likes' }, { status: 500 })
  }
}
