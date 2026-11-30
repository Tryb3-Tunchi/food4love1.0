'use client'

import {
  Eye,
  FileText,
  Percent,
  Radio,
  Repeat,
  Timer,
  UserPlus,
  UsersRound,
} from 'lucide-react'
import type { Metric } from '@/lib/admin/intelligence/series'
import type { ResolvedRange } from '@/lib/admin/intelligence/dateRange'
import type { CollectionState } from '@/lib/admin/intelligence/visitorMath'
import { CollectionStatus } from '@/components/admin/intelligence/CollectionStatus'
import {
  AreaChart,
  BarList,
  CardGridSkeleton,
  ErrorPanel,
  MetricCard,
  Page,
  Panel,
  RangeBar,
  RefreshButton,
  Unavailable,
  useAdminData,
  useRangeState,
} from '@/components/admin/intelligence/kit'

interface Collection {
  state: CollectionState
  enabled: boolean
  lastRecordedAt?: string | null
}

// The light, database-side figures that refresh by themselves (see visitorStats.ts).
type Stats =
  | {
      available: false
      cause?: 'missing' | 'error'
      collection: Collection
      reason: string
    }
  | {
      available: true
      collection: Collection
      metrics: Record<string, Metric>
      measurement: string
    }

type Visitors =
  | { available: false; collection?: Collection; reason: string }
  | {
      available: true
      analyticsEnabled: boolean
      collection: Collection
      exactCounts: boolean
      range: ResolvedRange
      truncated: boolean
      metrics: Record<string, Metric>
      tables: Record<string, { key: string; count: number }[]>
      audiences: { key: string; label: string; count: number }[]
    }

export default function VisitorsPage() {
  const { value, setValue, params } = useRangeState('30d')
  const { data, error, loading, reload } = useAdminData<Visitors>(
    'intelligence/visitors',
    params,
  )
  // Polled every 30 seconds while the page is visible. This section is cheap (database-side counts, cached
  // on the server); the heavier report above is loaded once and on the Refresh button.
  const stats = useAdminData<Stats>(
    'intelligence/visitor-stats',
    params,
    30_000,
  )
  const fresh = stats.data && stats.data.available ? stats.data : null
  const ok = data && data.available ? data : null
  const m = ok?.metrics
  const pick = (key: string): Metric | undefined =>
    fresh?.metrics[key] ?? m?.[key]
  // A database error in the exact counts must be visible even though the older figures can still be shown.
  const degraded =
    stats.data && !stats.data.available && stats.data.cause === 'error'
  const collection = degraded
    ? stats.data?.collection
    : (fresh?.collection ?? ok?.collection ?? stats.data?.collection)

  return (
    <Page
      title="Visitors"
      description="Everyone who visits Food4Love, registered or not. Only people who accepted the privacy banner are counted, so these are real but conservative numbers."
      actions={
        <>
          <RangeBar value={value} onChange={setValue} />
          <RefreshButton onClick={reload} loading={loading} />
        </>
      }
    >
      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <CardGridSkeleton count={8} />}
      {data && !data.available && (
        <>
          {collection && (
            <CollectionStatus
              state={collection.state}
              lastRecordedAt={collection.lastRecordedAt}
              live={Boolean(fresh)}
            />
          )}
          <Unavailable>{data.reason}</Unavailable>
        </>
      )}
      {ok && m && (
        <>
          {collection && (
            <CollectionStatus
              state={collection.state}
              lastRecordedAt={collection.lastRecordedAt}
              live={Boolean(fresh)}
              measurement={fresh?.measurement}
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {fresh && (
              <>
                <MetricCard
                  label="Visitors online now"
                  metric={fresh.metrics.onlineNow}
                  icon={Radio}
                />
                <MetricCard
                  label="Members online now"
                  metric={fresh.metrics.membersOnline}
                  icon={UsersRound}
                />
              </>
            )}
            <MetricCard
              label="Visits"
              metric={pick('visits')}
              icon={Eye}
              mode="total"
            />
            <MetricCard
              label="Unique visitors"
              metric={pick('uniqueVisitors')}
              icon={UsersRound}
            />
            <MetricCard
              label="First-time visitors"
              metric={pick('firstTime')}
              icon={UserPlus}
            />
            <MetricCard
              label="Returning visitors"
              metric={pick('returning')}
              icon={Repeat}
            />
            <MetricCard
              label="Visitors today"
              metric={pick('visitorsToday')}
              icon={UsersRound}
            />
            <MetricCard
              label="Visitors, last 7 days"
              metric={pick('visitorsWeek')}
              icon={UsersRound}
            />
            <MetricCard
              label="Visitors, last 30 days"
              metric={pick('visitorsMonth')}
              icon={UsersRound}
            />
            <MetricCard
              label="Page views"
              metric={pick('pageViews')}
              icon={FileText}
            />
            <MetricCard
              label="Average session"
              metric={m.avgSession}
              icon={Timer}
              seconds
            />
            <MetricCard
              label="Single-page sessions"
              metric={m.singlePageRate}
              icon={Percent}
              suffix="%"
            />
            <MetricCard
              label="Waitlist conversion"
              metric={m.waitlistConversion}
              icon={Percent}
              suffix="%"
            />
            <MetricCard
              label="Registration conversion"
              metric={m.registrationConversion}
              icon={Percent}
              suffix="%"
            />
          </div>

          <Panel title="Visits over time" hint={ok.range.label}>
            {(() => {
              const visits = pick('visits')
              return (
                visits?.status === 'ok' && (
                  <AreaChart points={visits.series} label="Visits" />
                )
              )
            })()}
          </Panel>

          <Panel
            title="Who they are"
            hint="Four different groups, never mixed. A visit never turns someone into a registered user."
          >
            <BarList
              items={ok.audiences.map((a) => ({
                key: a.key,
                label: a.label,
                value: a.count,
              }))}
            />
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Where visits begin" hint="Landing pages">
              <BarList
                items={ok.tables.landing.map((r) => ({
                  key: r.key,
                  label: r.key,
                  value: r.count,
                }))}
              />
            </Panel>
            <Panel
              title="Most viewed pages"
              hint="Page views, by page address (no query strings)"
            >
              <BarList
                items={ok.tables.pages.map((r) => ({
                  key: r.key,
                  label: r.key,
                  value: r.count,
                }))}
              />
            </Panel>
          </div>
          {ok.truncated && (
            <p className="text-xs text-[var(--admin-muted)]">
              {ok.exactCounts
                ? 'This period is very large, so the lists below (landing pages, top pages, session length, conversion) use the most recent 20,000 records. The visitor counts above are exact.'
                : 'This period is very large, so figures use the most recent 20,000 records.'}
            </p>
          )}
        </>
      )}
    </Page>
  )
}
