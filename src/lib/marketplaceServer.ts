import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adultStates } from '@/lib/adultCheck'
import { isMissingFunction } from '@/lib/marketplace'

// Which of these profiles may the member (actorId) like or match right now?
// Uses the database's single matching rule (food4love_matchable_ids_for: both onboarded, not
// suspended, adult-confirmed, not demo, opposite roles, not blocked either way). While the
// marketplace migration is not applied, falls back to the same checks done here, minus blocks
// (which do not exist before it). Never returns WHY a profile is excluded.
export async function matchableIds(
  admin: SupabaseClient,
  actorId: string,
  ids: string[],
): Promise<Set<string>> {
  const unique = Array.from(new Set(ids))
  if (unique.length === 0) return new Set()
  const result = new Set<string>()
  for (let i = 0; i < unique.length; i += 500) {
    const chunk = unique.slice(i, i + 500)
    const { data, error } = await admin.rpc('food4love_matchable_ids_for', {
      p_actor: actorId,
      p_ids: chunk,
    })
    if (error && isMissingFunction(error))
      return legacyMatchable(admin, actorId, unique)
    if (error) throw error
    for (const row of (data ?? []) as unknown[]) {
      const value =
        typeof row === 'string'
          ? row
          : (row as Record<string, unknown>)?.food4love_matchable_ids_for
      if (typeof value === 'string') result.add(value)
    }
  }
  return result
}

async function legacyMatchable(
  admin: SupabaseClient,
  actorId: string,
  ids: string[],
): Promise<Set<string>> {
  const { data: rows, error } = await admin
    .from('profiles')
    .select('id, role, suspended, onboarding_complete, is_demo')
    .in('id', [actorId, ...ids])
  if (error) throw error
  const byId = new Map((rows ?? []).map((r) => [r.id as string, r]))
  const actor = byId.get(actorId)
  const adults = await adultStates(admin, [actorId, ...ids])
  const ok = (
    p: (typeof rows extends (infer T)[] | null ? T : never) | undefined,
  ) =>
    !!p &&
    !p.suspended &&
    p.onboarding_complete === true &&
    !p.is_demo &&
    (p.role === 'cook' || p.role === 'buyer')
  if (!ok(actor) || adults.get(actorId) === 'required') return new Set()
  return new Set(
    ids.filter((id) => {
      const p = byId.get(id)
      return (
        id !== actorId &&
        ok(p) &&
        p!.role !== actor!.role &&
        adults.get(id) !== 'required'
      )
    }),
  )
}
