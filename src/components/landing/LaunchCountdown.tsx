'use client'

import { useEffect, useState } from 'react'

type Parts = { days: number; hours: number; minutes: number; seconds: number }

function remainingParts(milliseconds: number): Parts {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000))
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3_600),
    minutes: Math.floor((totalSeconds % 3_600) / 60),
    seconds: totalSeconds % 60,
  }
}

export function LaunchCountdown({ launchAt }: { launchAt: string | null }) {
  const [now, setNow] = useState<number | null>(null)

  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [])

  if (!launchAt || !Number.isFinite(Date.parse(launchAt))) {
    return (
      <p className="mt-6 text-body text-sm font-medium">
        Launch date will be announced.
      </p>
    )
  }

  const distance = now === null ? null : Date.parse(launchAt) - now
  if (distance !== null && distance <= 0) {
    return (
      <p className="mt-6 text-sm font-semibold text-meadow" role="status">
        Our planned launch date has arrived. Check back for the latest update.
      </p>
    )
  }

  const values = distance === null ? null : remainingParts(distance)
  const units: (keyof Parts)[] = ['days', 'hours', 'minutes', 'seconds']

  return (
    <div className="mt-7" aria-label="Launch countdown">
      <p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-meadow">
        The table is almost ready
      </p>
      <div className="grid max-w-md grid-cols-4 gap-2" aria-live="off">
        {units.map((unit) => (
          <div
            key={unit}
            className="rounded-xl border border-meadow/10 bg-white/75 px-2 py-3 text-center"
          >
            <span className="block font-heading text-2xl font-bold tabular-nums text-ink">
              {values ? String(values[unit]).padStart(2, '0') : '--'}
            </span>
            <span className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted">
              {unit}
            </span>
          </div>
        ))}
      </div>
      <p className="sr-only">
        The countdown shows days, hours, minutes and seconds.
      </p>
    </div>
  )
}
