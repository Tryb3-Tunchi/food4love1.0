import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CinematicHome } from '@/components/home/CinematicHome'

// Internal preview of the new cinematic homepage.
// It exists ONLY where FOOD4LOVE_HOMEPAGE_PREVIEW=1 is set for the running process (a local test
// session). Everywhere else, production included, it answers 404, so the public waitlist,
// launch mode and middleware are untouched. It is never indexed.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Homepage preview',
  robots: { index: false, follow: false },
}

export default function HomepagePreviewPage() {
  if (process.env.FOOD4LOVE_HOMEPAGE_PREVIEW?.trim() !== '1') notFound()
  return <CinematicHome />
}
