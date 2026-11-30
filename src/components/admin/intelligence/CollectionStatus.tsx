'use client'

import {
  COLLECTION_COPY,
  type CollectionState,
} from '@/lib/admin/intelligence/visitorMath'
import { fmtAgo } from '@/components/admin/intelligence/kit'

const TONE: Record<
  'warn' | 'bad' | 'info' | 'ok',
  { box: string; title: string }
> = {
  warn: { box: 'border-amber-500/40 bg-amber-500/5', title: 'text-amber-600' },
  bad: { box: 'border-red-500/40 bg-red-500/5', title: 'text-red-600' },
  info: { box: 'border-sky-500/40 bg-sky-500/5', title: 'text-sky-600' },
  ok: { box: 'border-emerald-500/30', title: 'text-emerald-600' },
}

// One honest sentence about whether visitor numbers can be trusted right now. "Working" is a single quiet
// line; the three problem states are boxes that say what is wrong, so a zero is never mistaken for "nothing".
export function CollectionStatus({
  state,
  lastRecordedAt,
  measurement,
  live = true,
}: {
  state: CollectionState
  lastRecordedAt?: string | null
  measurement?: string
  // false while the older, non-refreshing figures are shown (aggregate functions not installed)
  live?: boolean
}) {
  const copy = COLLECTION_COPY[state]
  if (state === 'working') {
    return (
      <p
        role="status"
        className="text-xs leading-relaxed text-[var(--admin-muted)]"
      >
        <span className="font-semibold text-emerald-600">{copy.title}.</span>{' '}
        {lastRecordedAt
          ? `Last activity recorded ${fmtAgo(lastRecordedAt)}. `
          : ''}
        {live
          ? 'Figures refresh by themselves every 30 seconds. '
          : 'Figures update when you press Refresh. '}
        {measurement ? measurement : copy.body}
      </p>
    )
  }
  return (
    <div
      role="status"
      className={`rounded-2xl border p-4 text-sm ${TONE[copy.tone].box}`}
    >
      <p className={`font-semibold ${TONE[copy.tone].title}`}>{copy.title}</p>
      <p className="mt-1 text-[var(--admin-muted)]">{copy.body}</p>
    </div>
  )
}
