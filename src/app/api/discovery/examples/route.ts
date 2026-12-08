import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { adultStates } from '@/lib/adultCheck'

export const runtime = 'nodejs'

// A read-only, non-actionable preview for explicitly designated demo profiles.
// Demo records never enter normal swipe/match queries and this route never returns IDs.
export async function GET() {
  const session = await createClient()
  const {
    data: { user },
  } = await session.auth.getUser()
  if (!user)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const admin = createAdminClient()
  const { data: viewer, error: viewerError } = await admin
    .from('profiles')
    .select('id, role, suspended, onboarding_complete')
    .eq('id', user.id)
    .maybeSingle()
  if (viewerError)
    return NextResponse.json({ error: 'Unavailable' }, { status: 503 })
  if (
    !viewer ||
    !['buyer', 'cook'].includes(viewer.role ?? '') ||
    viewer.suspended ||
    !viewer.onboarding_complete
  )
    return NextResponse.json({ error: 'Unavailable' }, { status: 403 })

  if ((await adultStates(admin, [user.id])).get(user.id) === 'required')
    return NextResponse.json(
      { error: 'Adult confirmation required' },
      { status: 403 },
    )

  const oppositeRole = viewer.role === 'buyer' ? 'cook' : 'buyer'
  const { data, error } = await admin
    .from('profiles')
    .select(
      'full_name, avatar_url, role, bio, location, cuisines, photos, price_min, price_max',
    )
    .eq('is_demo', true)
    .eq('role', oppositeRole)
    .eq('onboarding_complete', true)
    .eq('suspended', false)
    .limit(3)

  if (error) return NextResponse.json({ error: 'Unavailable' }, { status: 503 })

  return NextResponse.json(
    {
      examples: (data ?? []).map((profile) => ({
        ...profile,
        // Demo records are never represented as KYC-verified, even if a test account
        // was verified in the database for a separate test journey.
        is_verified: false,
        kyc_status: 'unverified',
      })),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
