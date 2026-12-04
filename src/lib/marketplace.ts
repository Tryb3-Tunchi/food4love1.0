// No imports on purpose: unit-tested with `node --test`.
//
// Why a like (or pass) did not go through, as ONE vocabulary shared by the API and the screens.
// The four cases need different recovery, so they are never merged into one message:
//   account_incomplete / age_confirmation_required  the SIGNED-IN member must do something first;
//                                                  the card stays, nothing else is shown about them
//   target_unavailable  that profile cannot be matched right now (we never say why: it may be
//                       private, such as adult confirmation); the card is dismissed
//   blocked             one of the two blocked the other; the card is dismissed
//   temporary           network or server trouble; the card stays so the member can try again
export type MarketplaceCode =
  | 'account_incomplete'
  | 'age_confirmation_required'
  | 'target_unavailable'
  | 'blocked'
  | 'temporary'

export const MARKETPLACE_MESSAGES: Record<MarketplaceCode, string> = {
  account_incomplete: 'Finish setting up your account to start matching.',
  age_confirmation_required: 'Confirm that you are 18 or older to continue.',
  target_unavailable: 'This profile is not available right now.',
  blocked: 'You can no longer connect with this member.',
  temporary: 'Something went wrong. Please try again.',
}

export interface SwipeFailure {
  code: MarketplaceCode
  message: string
  dismissCard: boolean // move past this profile without recording anything
  toastId: string // one toast at a time: a repeated failure replaces, never stacks
}

export function swipeFailure(code: unknown, message?: unknown): SwipeFailure {
  const known: MarketplaceCode =
    code === 'account_incomplete' ||
    code === 'age_confirmation_required' ||
    code === 'target_unavailable' ||
    code === 'blocked'
      ? code
      : 'temporary'
  return {
    code: known,
    message:
      known === 'temporary' && typeof message === 'string' && message
        ? message
        : MARKETPLACE_MESSAGES[known],
    dismissCard: known === 'target_unavailable' || known === 'blocked',
    toastId: `swipe-${known}`,
  }
}

// What the database function food4love_record_swipe answered, as an HTTP reply.
export function recordSwipeReply(result: unknown): {
  status: number
  body: Record<string, unknown>
} {
  const r = (result ?? {}) as {
    status?: string
    match?: boolean
    match_id?: string
  }
  if (r.status === 'ok')
    return {
      status: 200,
      body:
        r.match && typeof r.match_id === 'string'
          ? { match: true, match_id: r.match_id }
          : { match: false },
    }
  if (r.status === 'unavailable')
    return {
      status: 403,
      body: {
        error: MARKETPLACE_MESSAGES.target_unavailable,
        code: 'target_unavailable',
      },
    }
  if (r.status === 'blocked')
    return {
      status: 403,
      body: { error: MARKETPLACE_MESSAGES.blocked, code: 'blocked' },
    }
  if (r.status === 'invalid')
    return { status: 400, body: { error: 'Invalid swipe' } }
  return {
    status: 500,
    body: { error: MARKETPLACE_MESSAGES.temporary, code: 'temporary' },
  }
}

// A celebration only for a real, persisted match the member can open.
export function isRealMatch(result: unknown): result is {
  match: true
  match_id: string
} {
  const r = result as { match?: unknown; match_id?: unknown } | null
  return (
    !!r &&
    r.match === true &&
    typeof r.match_id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      r.match_id,
    )
  )
}

// PostgREST answers "function not found" with PGRST202 (and PostgreSQL with 42883) while the
// marketplace migration is not applied yet: callers then fall back to their previous checks.
export function isMissingFunction(error: unknown): boolean {
  const e = error as { code?: unknown; message?: unknown } | null
  return (
    !!e &&
    (e.code === 'PGRST202' ||
      e.code === '42883' ||
      (typeof e.message === 'string' &&
        /could not find the function|does not exist/i.test(e.message)))
  )
}
