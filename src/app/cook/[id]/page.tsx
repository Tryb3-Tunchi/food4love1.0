import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { formatNaira } from '@/lib/utils'
import { Star, MapPin, ChefHat, UtensilsCrossed } from 'lucide-react'
import type { Metadata } from 'next'
import type { Post } from '@/types/db'
import { PostFeed } from '@/components/posts/PostFeed'
import { AvailabilityCard } from '@/components/cook/AvailabilityCard'
import { StoryRow } from '@/components/cook/StoryRow'
import { StoryRing } from '@/components/stories/StoryRing'
import { ReportButton } from '@/components/reports/ReportButton'
import { BlockMemberButton } from '@/components/safety/BlockMemberButton'
import { TrackEvent } from '@/components/analytics/TrackEvent'
import { BackLink } from '@/components/matching/BackLink'
import { CookBookingPanel } from '@/components/booking/CookBookingPanel'
import { generalArea } from '@/lib/discovery/geo'
import { safeReturnPath } from '@/lib/profileLinks'
import { VerifiedBadge } from '@/components/ui/VerifiedBadge'

export async function generateMetadata({
  params,
}: {
  params: { id: string }
}): Promise<Metadata> {
  const sb = await createClient()
  const { data } = await sb
    .from('profiles')
    .select('full_name, bio, cuisines, avatar_url')
    .eq('id', params.id)
    .single()
  if (!data) return { title: 'Chef not found' }
  return {
    title: `${data.full_name} — Home Chef on Food4Love`,
    description:
      data.bio ??
      `${data.full_name} cooks ${data.cuisines?.join(', ')} on Food4Love`,
    openGraph: { images: data.avatar_url ? [data.avatar_url] : [] },
  }
}

export default async function CookPublicPage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams: { from?: string | string[] }
}) {
  const sb = await createClient()
  const {
    data: { user: viewer },
  } = await sb.auth.getUser()
  const { data: chef } = await sb
    .from('profiles')
    // Explicit columns, not '*': this page is public, so it must only ever ask
    // for what it shows. (Lets the database later hide the other columns from
    // logged-out visitors without breaking this page.)
    .select(
      'id, full_name, avatar_url, role, bio, location, cuisines, photos, price_min, price_max, rating, review_count, is_verified, suspended, daily_special:daily_specials(*)',
    )
    .eq('id', params.id)
    .eq('role', 'cook')
    .eq('suspended', false)
    .eq('daily_special.moderation_status', 'active')
    .single()
  if (!chef) notFound()

  // A signed-in member who is matched with this chef gets a Message button
  // instead of the sign-up prompt shown to visitors.
  let matchId: string | null = null
  let viewerIsCustomer = false
  if (viewer && viewer.id !== chef.id) {
    const { data: me } = await sb
      .from('profiles')
      .select('role')
      .eq('id', viewer.id)
      .maybeSingle()
    viewerIsCustomer = me?.role === 'buyer'
  }
  if (viewer && viewer.id !== chef.id) {
    const { data: matchRows } = await sb
      .from('matches')
      .select('id')
      .eq('status', 'matched')
      .or(
        `and(user1_id.eq.${viewer.id},user2_id.eq.${chef.id}),and(user1_id.eq.${chef.id},user2_id.eq.${viewer.id})`,
      )
      .order('created_at', { ascending: true })
      .limit(1)
    matchId = matchRows?.[0]?.id ?? null
  }
  const rawFrom = Array.isArray(searchParams.from)
    ? searchParams.from[0]
    : searchParams.from
  const showBack = !!safeReturnPath(rawFrom)

  const { data: postsData, error: postsError } = await sb
    .from('posts')
    .select('id, cook_id, story_id, image_url, video_url, caption, created_at')
    .eq('cook_id', chef.id)
    .order('created_at', { ascending: false })

  if (postsError) throw postsError
  const posts = (postsData ?? []) as Post[]

  const { data: availability } = await sb
    .from('cook_availability')
    .select('*')
    .eq('cook_id', chef.id)
    .maybeSingle()

  const { data: stories } = await sb
    .from('stories')
    .select('*')
    .eq('cook_id', chef.id)
    .gte('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })

  return (
    <div className="pb-10" style={{ background: 'var(--bg)' }}>
      <TrackEvent name="cook_profile_view" />
      {showBack && (
        <div className="px-4 pt-3">
          <BackLink from={rawFrom} />
        </div>
      )}
      {/* Hero */}
      <div className="relative">
        <div
          className="relative h-40 w-full overflow-hidden"
          style={{
            background:
              'linear-gradient(135deg, var(--accent-l), var(--divider))',
          }}
        >
          {chef.photos?.[0] && (
            <Image
              src={chef.photos[0]}
              alt={chef.full_name}
              fill
              className="object-cover opacity-70"
            />
          )}
        </div>

        <div className="px-4 pb-0">
          <div className="-mt-10 mb-3 flex items-end gap-4">
            <div className="relative">
              <StoryRing
                stories={[...(stories ?? [])].reverse()}
                author={{ name: chef.full_name, avatarUrl: chef.avatar_url }}
                shape="rounded"
              >
                <div
                  className="flex h-20 w-20 items-center justify-center rounded-2xl border-4 text-2xl font-bold shadow-lift"
                  style={{
                    background: 'var(--card)',
                    borderColor: 'var(--card)',
                    color: 'var(--accent)',
                  }}
                >
                  {chef.avatar_url ? (
                    <img
                      src={chef.avatar_url}
                      alt={chef.full_name}
                      className="h-full w-full rounded-xl object-cover"
                    />
                  ) : (
                    chef.full_name
                      .split(' ')
                      .map((n: string) => n[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()
                  )}
                </div>
              </StoryRing>
            </div>
          </div>

          <div className="flex items-start justify-between gap-3">
            <h1
              className="mb-0.5 flex min-w-0 items-center gap-1.5 font-heading text-2xl font-bold"
              style={{ color: 'var(--text-1)' }}
            >
              <span className="truncate">{chef.full_name}</span>
              {chef.is_verified && <VerifiedBadge size="h-5 w-5" />}
            </h1>
            <div className="flex shrink-0 gap-1.5">
              <ReportButton targetType="profile" targetId={chef.id} />
              {viewer && viewer.id !== chef.id && (
                <BlockMemberButton targetId={chef.id} name={chef.full_name} />
              )}
            </div>
          </div>
          <div className="mb-1.5 flex items-center gap-2">
            <span
              className="text-sm font-medium"
              style={{ color: 'var(--accent)' }}
            >
              Home Chef
            </span>
            {chef.rating && (
              <span className="f4l-badge f4l-badge-accent">
                <Star className="h-3 w-3" />
                {chef.rating.toFixed(1)}
              </span>
            )}
          </div>

          {generalArea(chef.location) && (
            <div className="mb-3 flex items-center gap-1.5">
              <MapPin
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: 'var(--text-3)' }}
              />
              <span className="text-sm" style={{ color: 'var(--text-3)' }}>
                {generalArea(chef.location) ?? 'Location on request'}
              </span>
            </div>
          )}

          {chef.bio && (
            <p
              className="mb-4 text-sm leading-relaxed"
              style={{ color: 'var(--text-2)' }}
            >
              {chef.bio}
            </p>
          )}

          {chef.cuisines?.length > 0 && (
            <div className="mb-5 flex flex-wrap gap-2">
              {chef.cuisines.map((c: string) => (
                <span key={c} className="f4l-badge f4l-badge-muted">
                  {c}
                </span>
              ))}
            </div>
          )}

          {stories && stories.length > 0 && (
            <div className="mb-5">
              <p className="f4l-section-label mb-2">Stories</p>
              <StoryRow stories={stories} />
            </div>
          )}

          {chef.price_min && (
            <div
              className="mb-5 flex items-center justify-between rounded-2xl p-4"
              style={{
                background: 'var(--accent-soft)',
                border:
                  '1px solid color-mix(in srgb, var(--accent) 18%, transparent)',
              }}
            >
              <div>
                <p className="f4l-section-label mb-1">Starting from</p>
                <p
                  className="font-heading text-xl font-bold"
                  style={{ color: 'var(--text-1)' }}
                >
                  {formatNaira(chef.price_min)}
                  {chef.price_max ? ` – ${formatNaira(chef.price_max)}` : '+'}
                </p>
              </div>
              <UtensilsCrossed
                className="h-8 w-8"
                style={{ color: 'var(--accent)' }}
              />
            </div>
          )}

          {availability && <AvailabilityCard availability={availability} />}

          {viewerIsCustomer && (
            <div className="mb-5">
              <CookBookingPanel
                cookId={chef.id}
                cookName={chef.full_name}
                matchId={matchId}
              />
            </div>
          )}

          {viewer ? (
            matchId && (
              <Link
                href={`/chat/${matchId}`}
                className="mb-6 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold text-white transition-all active:scale-95"
                style={{ background: 'var(--bubble-own)' }}
              >
                Message {chef.full_name.split(' ')[0]}
              </Link>
            )
          ) : (
            <>
              <Link
                href={`/signup?ref_chef=${params.id}`}
                className="mb-3 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold text-white transition-all active:scale-95"
                style={{
                  background: 'var(--accent)',
                  boxShadow: 'var(--shadow-warm)',
                }}
              >
                <ChefHat className="h-4 w-4" />
                Match with {chef.full_name.split(' ')[0]} →
              </Link>
              <p
                className="pb-6 text-center text-xs"
                style={{ color: 'var(--text-3)' }}
              >
                Join Food4Love to connect with {chef.full_name.split(' ')[0]}
              </p>
            </>
          )}
        </div>
      </div>

      <section className="px-4">
        <h2 className="mb-3 font-heading text-xl font-bold text-[var(--text-1)]">
          Posts
        </h2>
        <PostFeed posts={posts} emptyMessage="No posts shared yet." />
      </section>
    </div>
  )
}
