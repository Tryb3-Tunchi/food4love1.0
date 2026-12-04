import { createClient } from '@/lib/supabase/client'
import { type SwipeFailure, swipeFailure } from '@/lib/marketplace'

// Thrown when a like/pass was NOT saved. `failure` says what kind of problem it was, so the screen
// can recover correctly (dismiss the profile, ask the member to act, or let them retry).
export class SwipeError extends Error {
  failure: SwipeFailure
  constructor(failure: SwipeFailure) {
    super(failure.message)
    this.failure = failure
  }
}

export async function recordSwipe(
  swipedId: string,
  action: 'like' | 'pass' | 'superlike',
): Promise<{ match: boolean; match_id?: string }> {
  let response: Response
  try {
    response = await fetch('/api/swipes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_id: swipedId, action }),
    })
  } catch {
    throw new SwipeError(swipeFailure('temporary')) // offline / network
  }
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new SwipeError(swipeFailure(result.code, result.error))
  }
  return result
}

export async function getSwipesForUser(userId: string) {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('swipes')
    .select('swiped_id, action')
    .eq('swiper_id', userId)

  if (error) throw error
  return data ?? []
}
