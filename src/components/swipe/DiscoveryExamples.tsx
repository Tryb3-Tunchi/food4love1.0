'use client'

import Image from 'next/image'
import { useQuery } from '@tanstack/react-query'
import { ChefHat, Utensils } from 'lucide-react'

type ExampleProfile = {
  full_name: string | null
  avatar_url: string | null
  role: 'cook' | 'buyer'
  bio: string | null
  location: string | null
  cuisines: string[] | null
  photos: string[] | null
  price_min: number | null
  price_max: number | null
}

export function DiscoveryExamples({ enabled }: { enabled: boolean }) {
  const { data } = useQuery({
    queryKey: ['discovery-example-profiles'],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<ExampleProfile[]> => {
      const response = await fetch('/api/discovery/examples', {
        cache: 'no-store',
      })
      if (!response.ok) return []
      const body = await response.json()
      return Array.isArray(body.examples) ? body.examples : []
    },
  })

  if (!enabled || !data?.length) return null

  return (
    <section
      className="w-full max-w-4xl"
      aria-labelledby="discovery-examples-title"
    >
      <div className="mb-4 text-center">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent)]">
          A preview of the community
        </p>
        <h4
          id="discovery-examples-title"
          className="mt-1 font-heading text-lg font-bold text-[var(--text-1)]"
        >
          Example profiles
        </h4>
        <p className="mt-1 text-xs text-[var(--text-3)]">
          These examples are for browsing only. You cannot match, message, or
          book them.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((profile, index) => (
          <article
            key={`${profile.role}-${index}`}
            className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] text-left shadow-sm"
          >
            {profile.avatar_url ? (
              <div className="relative h-36 bg-[var(--bg)]">
                <Image
                  src={profile.avatar_url}
                  alt=""
                  fill
                  sizes="(max-width: 640px) 90vw, 280px"
                  className="object-cover"
                />
              </div>
            ) : (
              <div className="flex h-36 items-center justify-center bg-[var(--accent-soft)] text-[var(--accent)]">
                {profile.role === 'cook' ? (
                  <ChefHat className="h-9 w-9" />
                ) : (
                  <Utensils className="h-9 w-9" />
                )}
              </div>
            )}
            <div className="p-4">
              <p className="truncate font-semibold text-[var(--text-1)]">
                {profile.full_name ||
                  (profile.role === 'cook' ? 'Home cook' : 'Food lover')}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-3)]">
                {profile.role === 'cook' ? 'Home cook' : 'Food lover'}
                {profile.location ? ` · ${profile.location}` : ''}
              </p>
              {profile.bio && (
                <p className="mt-2 line-clamp-2 text-sm leading-5 text-[var(--text-2)]">
                  {profile.bio}
                </p>
              )}
              {!!profile.cuisines?.length && (
                <p className="mt-2 line-clamp-1 text-xs text-[var(--text-3)]">
                  {profile.cuisines.slice(0, 3).join(' · ')}
                </p>
              )}
              <span className="mt-3 inline-flex rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[0.65rem] font-semibold text-[var(--accent)]">
                Example · not verified
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
