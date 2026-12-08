export type LaunchMode = 'prelaunch' | 'live'

// A missing or invalid setting keeps the public site in its existing pre-launch state.
export function getLaunchMode(
  value = process.env.FOOD4LOVE_LAUNCH_MODE,
): LaunchMode {
  return value?.trim().toLowerCase() === 'live' ? 'live' : 'prelaunch'
}

// Require an absolute ISO timestamp so the countdown is identical for every visitor
// and does not silently shift with the visitor's local timezone.
export function getLaunchTimestamp(
  value = process.env.FOOD4LOVE_LAUNCH_AT,
): string | null {
  if (!value?.trim()) return null
  const candidate = value.trim()
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      candidate,
    )
  )
    return null
  const calendarDate = candidate.slice(0, 10)
  if (
    new Date(`${calendarDate}T00:00:00Z`).toISOString().slice(0, 10) !==
    calendarDate
  )
    return null
  const parsed = Date.parse(candidate)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null
}
