'use client'

import Link from 'next/link'
import { motion } from 'framer-motion'
import { MapPin, Utensils } from 'lucide-react'
import { Brand } from '@/components/ui/Brand'
import { LegalFooter } from '@/components/legal/LegalFooter'
import { LaunchCountdown } from '@/components/landing/LaunchCountdown'
import { WaitlistForm } from '@/components/landing/WaitlistForm'

export function WaitlistLanding({
  launchAt = null,
}: {
  launchAt?: string | null
}) {
  return (
    <main className="relative isolate flex min-h-screen items-center overflow-hidden bg-cream px-5 py-8 text-ink sm:px-8">
      <div
        className="waitlist-map-bg pointer-events-none absolute inset-0 -z-10"
        aria-hidden="true"
      />
      <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-cream/75 via-cream/90 to-cream" />

      <div className="mx-auto w-full max-w-6xl">
        <header className="flex items-center justify-between">
          <Brand href="/waitlist" size="regular" />
          <div className="flex items-center gap-2">
            <Link
              href="/signup"
              className="rounded-lg px-3 py-2 text-body text-sm font-semibold transition hover:bg-white/70 hover:text-ink"
            >
              Create account
            </Link>
            <Link
              href="/login"
              className="rounded-lg px-3 py-2 text-body text-sm font-semibold transition hover:bg-white/70 hover:text-ink"
            >
              Sign in
            </Link>
          </div>
        </header>

        <div className="grid items-center gap-12 py-16 lg:grid-cols-[1fr_0.82fr] lg:py-24">
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="max-w-2xl"
          >
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-meadow/15 bg-white/75 px-3.5 py-2 text-xs font-bold uppercase text-meadow">
              <span className="h-2 w-2 animate-pulse rounded-full bg-pepper" />
              Pre-launch list is open
            </div>
            <h1 className="font-heading text-5xl font-bold leading-[1.03] sm:text-6xl lg:text-7xl">
              Good food is closer than you think.
            </h1>
            <p className="mt-6 max-w-xl text-base text-body leading-8 sm:text-lg">
              We are bringing neighborhood home cooks and the people who love
              their food together. Join the early list for launch news and a
              first taste of what is next.
            </p>
            <p className="mt-3 max-w-xl text-body text-sm leading-7">
              For celebrations and larger gatherings, Food4Love also connects
              people with professional chefs.
            </p>
            <LaunchCountdown launchAt={launchAt} />
            <div className="mt-9 flex flex-wrap gap-x-6 gap-y-3 text-body text-sm font-semibold">
              <span className="inline-flex items-center gap-2">
                <MapPin className="h-4 w-4 text-meadow" />
                Local cooks, discovered nearby
              </span>
              <span className="inline-flex items-center gap-2">
                <Utensils className="h-4 w-4 text-pepper" />
                Meals made in real kitchens
              </span>
            </div>
          </motion.section>

          <motion.section
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.12 }}
            className="relative"
            aria-labelledby="waitlist-title"
          >
            <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-meadow/10 blur-2xl" />
            <WaitlistForm />
          </motion.section>
        </div>
        <LegalFooter className="mt-10" />
      </div>
    </main>
  )
}
