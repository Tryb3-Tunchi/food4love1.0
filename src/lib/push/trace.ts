// A short, local log of what happened while turning notifications on, kept on THIS device only
// (localStorage) so a "Copy device report" can show exactly which step stopped on a real phone.
// Never stores an address, key, endpoint, account id or message text: step names, browser reason
// strings (URLs removed) and times only. Capped at the last 40 entries.

export interface TraceEntry {
  t: string // ISO time
  step: string
  detail?: string
}

const KEY = 'food4love-push-trace'
const MAX = 40

function clean(text: string) {
  return text
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[url]')
    .replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      '[id]',
    )
    .slice(0, 160)
}

export function readTrace(): TraceEntry[] {
  try {
    const raw = window.localStorage.getItem(KEY)
    const value = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(value) ? (value as TraceEntry[]).slice(-MAX) : []
  } catch {
    return []
  }
}

export function trace(step: string, detail?: string) {
  try {
    const entry: TraceEntry = { t: new Date().toISOString(), step: clean(step) }
    if (detail) entry.detail = clean(detail)
    const next = [...readTrace(), entry].slice(-MAX)
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // storage unavailable (private mode, tests without a window): the log is best effort
  }
}

export function clearTrace() {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}
