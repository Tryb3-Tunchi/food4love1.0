import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isMissingFunction } from '@/lib/marketplace'

// Removes one of the signed-in member's own blocks. Only the block is removed: a match that the
// block ended stays ended, and nothing is restored automatically.
export async function DELETE(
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
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

  const { error } = await createAdminClient().rpc('food4love_unblock_member', {
    p_blocker: user.id,
    p_blocked: params.id,
  })
  if (error && isMissingFunction(error))
    return NextResponse.json(
      { error: 'Blocking is not available yet', code: 'unavailable' },
      { status: 503 },
    )
  if (error)
    return NextResponse.json(
      { error: 'Could not unblock this member. Please try again.' },
      { status: 500 },
    )
  return NextResponse.json({ unblocked: true })
}
