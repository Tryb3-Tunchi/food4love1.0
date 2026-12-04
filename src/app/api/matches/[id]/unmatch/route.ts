import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isMissingFunction } from '@/lib/marketplace'

// Ends one of the signed-in member's own matches. The database function checks that they are a
// participant and that it is still active, and records who ended it and when. Messages are kept
// (moderation and disputes) but can no longer be read or sent in the app. Bookings are untouched.
// Liking each other again never reopens it.
export async function POST(
  _request: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = await createClient()
  const {
    data: { user },
  } = await session.auth.getUser()
  if (!user)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!z.string().uuid().safeParse(params.id).success)
    return NextResponse.json({ error: 'Invalid match' }, { status: 400 })

  const { data, error } = await createAdminClient().rpc('food4love_end_match', {
    p_actor: user.id,
    p_match: params.id,
  })
  if (error && isMissingFunction(error))
    return NextResponse.json(
      { error: 'Unmatching is not available yet', code: 'unavailable' },
      { status: 503 },
    )
  if (error)
    return NextResponse.json(
      { error: 'Could not end this match. Please try again.' },
      { status: 500 },
    )
  if (data !== true)
    return NextResponse.json(
      { error: 'This match is not active', code: 'not_active' },
      { status: 409 },
    )
  return NextResponse.json({ ended: true })
}
