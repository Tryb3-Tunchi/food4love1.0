// Pure module with NO imports so it can be unit-tested with node --test.

// Cache key for an admin section. The resolved range of a rolling preset ("today", "7d", "30d") ends at
// the request time, so its `to` changes on every request: a key that includes it NEVER matches and the
// cache does nothing. Rolling presets are therefore keyed by their (stable, Lagos-midnight) start only;
// the cache time-to-live bounds how stale they can be. A custom range is keyed by the dates the admin
// typed.
export function sectionCacheKey(input: {
  section: string
  preset: string
  from: string
  to: string
  requestedFrom?: string | null
  requestedTo?: string | null
  country?: string | null
}): string {
  const custom = input.preset === 'custom'
  return [
    input.section,
    input.preset,
    input.from, // the start moves only at Lagos midnight (or for a custom range)
    custom ? (input.requestedTo ?? input.to) : '',
    input.country ?? '',
  ].join('|')
}

export class TtlCache<T> {
  private items = new Map<string, { at: number; value: T }>()
  private readonly ttlMs: number
  private readonly maxEntries: number
  // (no constructor parameter properties: this module is also run directly by Node's type stripping in tests)
  constructor(ttlMs: number, maxEntries = 200) {
    this.ttlMs = ttlMs
    this.maxEntries = maxEntries
  }

  get(key: string, now: number = Date.now()): T | undefined {
    const hit = this.items.get(key)
    if (!hit) return undefined
    if (now - hit.at >= this.ttlMs) {
      this.items.delete(key)
      return undefined
    }
    return hit.value
  }

  set(key: string, value: T, now: number = Date.now()) {
    if (this.items.size >= this.maxEntries) this.items.clear()
    this.items.set(key, { at: now, value })
  }

  clear() {
    this.items.clear()
  }

  get size() {
    return this.items.size
  }
}

// How long each section may be served from memory on one server instance. Cheap, fast-moving numbers
// are cached briefly; heavy reports a little longer.
export function sectionTtlMs(section: string): number {
  if (section === 'visitor-stats') return 15_000
  if (section === 'live') return 0 // never cached
  return 30_000
}
