'use client'

// Calls for the member safety actions. Each returns an error message, or null on success.
async function call(url: string, init: RequestInit): Promise<string | null> {
  try {
    const response = await fetch(url, init)
    if (response.ok) return null
    const body = (await response.json().catch(() => ({}))) as {
      error?: string
    }
    if (response.status === 401) return 'Sign in to do this.'
    return body.error ?? 'Something went wrong. Please try again.'
  } catch {
    return 'You seem to be offline. Please try again.'
  }
}

export const blockMember = (targetId: string) =>
  call('/api/blocks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target_id: targetId }),
  })

export const unblockMember = (targetId: string) =>
  call(`/api/blocks/${encodeURIComponent(targetId)}`, { method: 'DELETE' })

export const unmatch = (matchId: string) =>
  call(`/api/matches/${encodeURIComponent(matchId)}/unmatch`, {
    method: 'POST',
  })

// Query keys whose data changes when someone is blocked or unmatched.
export const SAFETY_REFRESH_KEYS = [
  ['matches'],
  ['likes'],
  ['match-requests'],
  ['swipe-candidates'],
  ['match'],
  ['blocked-members'],
] as const
