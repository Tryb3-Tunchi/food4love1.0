import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isMissingFunction } from '@/lib/marketplace'

// Member-to-member blocking, enforced in the database (not only hidden in the app):
//   * the two members disappear from each other's discovery and likes lists;
//   * neither can like the other; an active match between them ends, so neither can message;
//   * the blocked member is never told, and never sees the block;
//   * bookings and payments are NOT changed (they are commitments; use Support for disputes);
//   * unblocking removes the block only: an ended match stays ended.

async function signedIn() {
  const session = await createClient()
  const {
    data: { user },
  } = await session.auth.getUser()
  return user
}

// The signed-in member's own blocks (safe profile fields only).
export async function GET() {
  const user = await signedIn()
  if (!user)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const admin = createAdminClient()
  const { data: blocks, error } = await admin
    .from('member_blocks')
    .select('blocked_id, created_at')
    .eq('blocker_id', user.id)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) return NextResponse.json({ items: [] }) // table not there yet: nobody blocked
  const ids = (blocks ?? []).map((b) => b.blocked_id as string)
  const { data: people } = ids.length
    ? await admin
        .from('profiles')
        .select('id, full_name, avatar_url, role')
        .in('id', ids)
    : { data: [] }
  const byId = new Map((people ?? []).map((p) => [p.id as string, p]))
  return NextResponse.json({
    items: (blocks ?? []).map((b) => {
      const p = byId.get(b.blocked_id as string)
      return {
        id: b.blocked_id,
        created_at: b.created_at,
        full_name: p?.full_name ?? 'Food4Love member',
        avatar_url: p?.avatar_url ?? null,
        role: p?.role ?? null,
      }
    }),
  })
}

const bodySchema = z.object({ target_id: z.string().uuid() })

export async function POST(request: NextRequest) {
  const user = await signedIn()
  if (!user)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success || parsed.data.target_id === user.id)
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

  const { data, error } = await createAdminClient().rpc(
    'food4love_block_member',
    { p_blocker: user.id, p_blocked: parsed.data.target_id },
  )
  if (error && isMissingFunction(error))
    return NextResponse.json(
      { error: 'Blocking is not available yet', code: 'unavailable' },
      { status: 503 },
    )
  if (error || (data as { status?: string } | null)?.status !== 'ok')
    return NextResponse.json(
      { error: 'Could not block this member. Please try again.' },
      { status: error ? 500 : 400 },
    )
  return NextResponse.json({ blocked: true })
}
