import Link from 'next/link'
import {
  ArrowRight,
  ChefHat,
  Heart,
  MessageCircle,
  Utensils,
} from 'lucide-react'
import { Brand } from '@/components/ui/Brand'

const STEPS = [
  {
    icon: Heart,
    title: 'Discover people through food',
    copy: 'Find home cooks and food lovers nearby, then connect around the meals and traditions you enjoy.',
  },
  {
    icon: MessageCircle,
    title: 'Get to know each other',
    copy: 'Match and chat directly before planning a meal together.',
  },
  {
    icon: ChefHat,
    title: 'Plan the right experience',
    copy: 'Connect with a home cook for an in-home meal, or explore professional chefs for larger gatherings.',
  },
]

export function LiveLanding() {
  return (
    <main className="min-h-screen bg-cream text-ink">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand href="/" size="regular" />
        <nav className="flex items-center gap-2">
          <Link
            href="/waitlist"
            className="hidden rounded-full px-4 py-2 text-body text-sm font-semibold hover:bg-white sm:inline-flex"
          >
            Launch updates
          </Link>
          <Link
            href="/login"
            className="rounded-full px-4 py-2 text-body text-sm font-semibold hover:bg-white"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-pepper px-5 text-sm font-bold text-white shadow-warm transition hover:bg-[#d9482a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pepper focus-visible:ring-offset-2"
          >
            Get started <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </nav>
      </header>

      <section className="relative isolate overflow-hidden px-5 py-16 sm:px-8 sm:py-24">
        <div
          aria-hidden="true"
          className="waitlist-map-bg pointer-events-none absolute inset-0 -z-10 opacity-70"
        />
        <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-meadow/15 bg-white/75 px-4 py-2 text-xs font-bold uppercase tracking-wide text-meadow">
              <Utensils className="h-4 w-4" aria-hidden="true" /> Food brings us
              together
            </p>
            <h1 className="mt-6 font-heading text-5xl font-bold leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
              Find your people around a table.
            </h1>
            <p className="mt-6 max-w-2xl text-base text-body leading-8 sm:text-lg">
              Food4Love helps food lovers discover local home cooks, connect and
              chat, then plan a meal together. For celebrations and larger
              gatherings, meet professional chefs who bring the experience to
              you.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/signup"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-pepper px-6 text-sm font-bold text-white shadow-warm transition hover:bg-[#d9482a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pepper focus-visible:ring-offset-2"
              >
                Join as a food lover{' '}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/signup?role=cook"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-meadow/20 bg-white/80 px-6 text-sm font-bold text-meadow transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-meadow focus-visible:ring-offset-2"
              >
                Join as a cook
              </Link>
            </div>
          </div>
          <div className="rounded-[2rem] border border-white bg-white/85 p-6 shadow-float backdrop-blur sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-pepper">
              How Food4Love works
            </p>
            <ol className="mt-6 space-y-6">
              {STEPS.map(({ icon: Icon, title, copy }, index) => (
                <li key={title} className="flex gap-4">
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-mint text-meadow"
                    aria-hidden="true"
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-heading text-lg font-bold">
                      {index + 1}. {title}
                    </p>
                    <p className="mt-1 text-body text-sm leading-6">{copy}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <footer className="border-t border-meadow/10 px-5 py-8 text-center text-body text-sm sm:px-8">
        A more personal way to share good food.{' '}
        <Link
          href="/waitlist"
          className="ml-1 font-semibold text-meadow underline underline-offset-4"
        >
          Get launch updates
        </Link>
      </footer>
    </main>
  )
}
