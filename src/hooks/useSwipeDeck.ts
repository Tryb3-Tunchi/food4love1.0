'use client'

import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/stores/useAuthStore'
import { isMissingFunction } from '@/lib/marketplace'
import { ageGate, mayUseSocialFeatures } from '@/lib/ageGate'

export interface SwipeCard {
  id: string
  role: 'cook' | 'buyer'
  kyc_status: 'unverified' | 'pending' | 'verified' | 'rejected'
  full_name: string
  bio: string | null
  avatar_url: string | null
  cuisines: string[]
  price_min: number | null
  price_max: number | null
  location: string | null
  rating: number | null
  photos: string[] | null
  daily_specials?: { title: string; price: number }[] | null
  // Exact coordinates are never requested from the database for the deck.
  lat?: number | null
  lng?: number | null
}

const DECK_SIZE = 20
// Fetched before the eligibility check, so the deck still fills when some are filtered out.
const CANDIDATE_POOL = 60

// The discovery deck. Only profiles the member can actually like are shown: the database's single
// matching rule (food4love_matchable_ids) removes ineligible profiles and returns ids only.
// Explicit demo targets are included by the server eligibility function, which returns ids only.
// Internal demo metadata is never selected into the browser. Swiping still goes through
// /api/swipes, which applies the same rule and creates matches atomically.
export function useSwipeDeck(filters?: {
  cuisines?: string[]
  priceMax?: number
  distance?: number
}) {
  const supabase = createClient()
  const profile = useAuthStore((s) => s.profile)
  const userId = profile?.id
  const queryClient = useQueryClient()

  const {
    data: candidates = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['swipe-candidates', userId, filters],
    queryFn: async () => {
      if (!userId) return []

      const { data: swiped, error: swipedError } = await supabase
        .from('swipes')
        .select('swiped_id')
        .eq('swiper_id', userId)
      if (swipedError) throw swipedError

      const swipedIds = swiped?.map((s) => s.swiped_id) ?? []
      const swipedIdSet = new Set(swipedIds)

      const { data: myProfile, error: profileError } = await supabase
        .from('profiles')
        .select('role, cuisines, price_max')
        .eq('id', userId)
        .single()
      if (profileError) throw profileError

      const isBuyer = myProfile?.role === 'buyer'

      let query = supabase
        .from('profiles')
        .select(
          'id, full_name, bio, avatar_url, role, kyc_status, is_verified, cuisines, price_min, price_max, location, rating, photos',
        )
        .eq('role', isBuyer ? 'cook' : 'buyer')
        .eq('onboarding_complete', true)
        .eq('suspended', false)

      query = query.neq('id', userId)

      if (filters?.cuisines && filters.cuisines.length > 0) {
        query = query.overlaps('cuisines', filters.cuisines)
      }

      if (isBuyer && filters?.priceMax) {
        query = query.lte('price_min', filters.priceMax)
      }
      query = query.order('id', { ascending: true })

      const cooks: SwipeCard[] = []
      const seenIds = new Set<string>()
      let page = 0
      while (cooks.length < DECK_SIZE) {
        const { data, error: queryError } = await query.range(
          page * CANDIDATE_POOL,
          (page + 1) * CANDIDATE_POOL - 1,
        )

        if (queryError) {
          console.error('Swipe query error:', queryError)
          throw queryError
        }

        const batch = (data ?? []).filter((candidate) => {
          if (
            candidate.id === userId ||
            swipedIdSet.has(candidate.id) ||
            seenIds.has(candidate.id)
          )
            return false
          seenIds.add(candidate.id)
          return true
        })
        if (batch.length > 0) {
          const { data: allowed, error: allowedError } = await supabase.rpc(
            'food4love_matchable_ids',
            { p_ids: batch.map((candidate) => candidate.id) },
          )
          if (allowedError && !isMissingFunction(allowedError))
            throw allowedError
          const eligible = allowedError
            ? batch
            : (() => {
                const ids = new Set(
                  ((allowed ?? []) as unknown[]).map((row) =>
                    typeof row === 'string'
                      ? row
                      : (row as Record<string, unknown>)
                          ?.food4love_matchable_ids,
                  ),
                )
                return batch.filter((candidate) => ids.has(candidate.id))
              })()
          cooks.push(...(eligible as SwipeCard[]))
        }
        if (!data || data.length < CANDIDATE_POOL) break
        page += 1
      }
      const deck = cooks.slice(0, DECK_SIZE)

      if (isBuyer && deck.length > 0) {
        const cookIds = deck.map((c) => c.id)
        const { data: specials } = await supabase
          .from('daily_specials')
          .select('cook_id, title, price')
          .in('cook_id', cookIds)
          .eq('moderation_status', 'active')
          .gte('available_until', new Date().toISOString())

        const specialsMap = new Map<
          string,
          { title: string; price: number }[]
        >()
        specials?.forEach((s) => {
          if (!specialsMap.has(s.cook_id)) specialsMap.set(s.cook_id, [])
          specialsMap.get(s.cook_id)!.push({ title: s.title, price: s.price })
        })

        return deck.map((c) => ({
          ...c,
          daily_specials: specialsMap.get(c.id) ?? null,
        })) as SwipeCard[]
      }

      return deck
    },
    enabled:
      !!userId && mayUseSocialFeatures(ageGate(profile?.age_confirmed_at)),
    staleTime: 1000 * 60 * 5,
  })

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['swipe-candidates'] })
  }, [queryClient])

  return {
    cards: candidates,
    data: candidates,
    isLoading,
    error,
    refresh,
    refetch: refresh,
  }
}
