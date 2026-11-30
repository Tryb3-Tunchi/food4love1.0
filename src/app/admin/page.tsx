'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  CalendarDays,
  ChefHat,
  Eye,
  Heart,
  ListChecks,
  MessageCircle,
  MessagesSquare,
  Radio,
  Sparkles,
  UserPlus,
  Users,
  UsersRound,
} from 'lucide-react'
import type { Metric } from '@/lib/admin/intelligence/series'
import type { ResolvedRange } from '@/lib/admin/intelligence/dateRange'
import {
  AreaChart,
  CardGridSkeleton,
  ErrorPanel,
  MetricCard,
  Page,
  Panel,
  RangeBar,
  RefreshButton,
  fmtAgo,
  useAdminData,
  useRangeState,
} from '@/components/admin/intelligence/kit'
import type { CollectionState } from '@/lib/admin/intelligence/visitorMath'
import { CollectionStatus } from '@/components/admin/intelligence/CollectionStatus'

interface VisitorCollection {
  state: CollectionState
  enabled: boolean
  lastRecordedAt?: string | null
}

// The light, database-side visitor figures that refresh by themselves (see visitorStats.ts).
type VisitorStats =
  | {
      available: false
      cause?: 'missing' | 'error'
      collection: VisitorCollection
    }
  | {
      available: true
      collection: VisitorCollection
      metrics: Record<string, Metric>
    }

interface Overview {
  range: ResolvedRange
  metrics: Record<string, Metric>
  analyticsEnabled: boolean
  collection?: VisitorCollection | null
  generatedAt: string
}

export default function ExecutiveDashboard() {
  const { value, setValue, params } = useRangeState('30d')
  const { data, error, loading, reload } = useAdminData<Overview>(
    'intelligence/overview',
    params,
  )
  // Polled every 30 seconds while the tab is visible: cheap database-side counts, cached on the server.
  const stats = useAdminData<VisitorStats>(
    'intelligence/visitor-stats',
    params,
    30_000,
  )
  const fresh = stats.data && stats.data.available ? stats.data : null
  // A database error in the exact counts must be visible even though the older figures can still be shown.
  const degraded =
    stats.data && !stats.data.available && stats.data.cause === 'error'
  const collection = degraded
    ? stats.data?.collection
    : (fresh?.collection ?? data?.collection ?? stats.data?.collection)
  const router = useRouter()
  // Staff without analytics access keep landing where they always have: the
  // original dashboard (now "Needs attention"). Nothing changes for them.
  useEffect(() => {
    if (error === 'Forbidden') router.replace('/admin/operations')
  }, [error, router])
  const m = data?.metrics
  const pick = (key: string): Metric | undefined =>
    fresh?.metrics[key] ?? m?.[key]
  const visitsOff =
    m?.visits?.status === 'unavailable' || data?.analyticsEnabled === false

  return (
    <Page
      title="Executive dashboard"
      description="How many people visit, join and use Food4Love, and how that is changing. Every figure comes from the database; anything not being collected says so."
      actions={
        <>
          <RangeBar value={value} onChange={setValue} />
          <RefreshButton onClick={reload} loading={loading} />
        </>
      }
    >
      {error === 'Forbidden' ? (
        <Panel title="Your staff access does not include analytics">
          <p className="text-sm text-[var(--admin-muted)]">
            You can still use the sections your role allows from the menu. The{' '}
            <Link
              href="/admin/operations"
              className="font-semibold underline underline-offset-2"
            >
              Needs attention
            </Link>{' '}
            page shows the counts your access covers. A Super Admin can add
            analytics access in Staff access.
          </p>
        </Panel>
      ) : (
        error && <ErrorPanel message={error} onRetry={reload} />
      )}
      {loading && !data && <CardGridSkeleton count={12} />}

      {m && (
        <>
          {collection ? (
            <CollectionStatus
              state={collection.state}
              lastRecordedAt={collection.lastRecordedAt}
              live={Boolean(fresh)}
            />
          ) : (
            visitsOff && (
              <div
                role="status"
                className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm"
              >
                <p className="font-semibold text-amber-600">
                  Visitor tracking is not switched on yet
                </p>
                <p className="mt-1 text-[var(--admin-muted)]">
                  Visits, unique visitors and online-now need the analytics
                  database migration applied AND the analytics switch turned on.
                  Earlier visits cannot be recovered because they were never
                  recorded.
                </p>
              </div>
            )
          )}

          <Section
            title="Audience"
            hint="Who is on Food4Love, from visitors to members"
          >
            <MetricCard
              label="Registered members"
              metric={m.registered}
              icon={Users}
              href="/admin/users"
              mode="total"
            />
            <MetricCard
              label="Waitlist members"
              metric={m.waitlist}
              icon={ListChecks}
              href="/admin/waitlist"
              mode="total"
            />
            <MetricCard
              label="Website visits"
              metric={pick('visits')}
              icon={Eye}
              href="/admin/analytics/visitors"
              mode="total"
            />
            <MetricCard
              label="Unique visitors"
              metric={pick('uniqueVisitors')}
              icon={UsersRound}
              href="/admin/analytics/visitors"
              mode="total"
            />
            <MetricCard
              label="Online now"
              metric={pick('onlineNow') ?? m.activeNow}
              icon={Radio}
              href="/admin/live"
            />
            {(fresh || m.membersOnline) && (
              <MetricCard
                label="Members online now"
                metric={pick('membersOnline')}
                icon={Users}
                href="/admin/live"
              />
            )}
          </Section>

          <Section
            title="New registrations"
            hint="Compared with the previous equivalent period"
          >
            <MetricCard
              label="Joined today"
              metric={m.newToday}
              icon={UserPlus}
              href="/admin/users"
            />
            <MetricCard
              label="Joined in the last 7 days"
              metric={m.newWeek}
              icon={CalendarDays}
              href="/admin/users"
            />
            <MetricCard
              label="Joined in the last 30 days"
              metric={m.newMonth}
              icon={CalendarDays}
              href="/admin/users"
            />
          </Section>

          <Section title="Community" hint="Chefs, matches and conversations">
            <MetricCard
              label="Cooks registered"
              metric={m.cooks}
              icon={ChefHat}
              href="/admin/cooks"
              mode="total"
            />
            <MetricCard
              label="Professional chefs"
              metric={m.chefs}
              icon={Sparkles}
              href="/admin/cooks"
            />
            <MetricCard
              label="Matches created"
              metric={m.matches}
              icon={Heart}
              href="/admin/conversations"
              mode="total"
            />
            <MetricCard
              label="Conversations"
              metric={m.conversations}
              icon={MessageCircle}
              href="/admin/conversations"
              mode="total"
            />
            <MetricCard
              label="Messages exchanged"
              metric={m.messages}
              icon={MessagesSquare}
              href="/admin/conversations"
              mode="total"
            />
          </Section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Registrations over time" hint={data.range.label}>
              {m.registered?.status === 'ok' && (
                <AreaChart
                  points={m.registered.series}
                  label="New registrations"
                />
              )}
            </Panel>
            <Panel title="Waitlist sign-ups over time" hint={data.range.label}>
              {m.waitlist?.status === 'ok' && (
                <AreaChart
                  points={m.waitlist.series}
                  label="New waitlist members"
                />
              )}
            </Panel>
          </div>

          <p className="text-xs text-[var(--admin-muted)]">
            Updated {fmtAgo(data.generatedAt)}. Figures are cached for 30
            seconds. Need the older counts for disputes, verifications and
            suspensions? They are on the{' '}
            <Link
              href="/admin/operations"
              className="font-semibold underline underline-offset-2"
            >
              Operations overview
            </Link>
            .
          </p>
        </>
      )}
    </Page>
  )
}

function Section({
  title,
  hint,
  children,
}: {
  title: string
  hint: string
  children: React.ReactNode
}) {
  return (
    <section aria-label={title}>
      <div className="mb-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--admin-muted)]">
          {title}
        </h2>
        <p className="text-xs text-[var(--admin-muted)]">{hint}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>
    </section>
  )
}
