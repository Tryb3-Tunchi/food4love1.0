import { WaitlistLanding } from '@/components/landing/WaitlistLanding'
import { LiveLanding } from '@/components/landing/LiveLanding'
import { getLaunchMode } from '@/lib/launchMode'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Food4Love | Find your people around a table',
  description:
    'Discover home cooks, connect with food lovers and plan meals together. Find professional chefs for larger gatherings.',
}

export default function LandingPage() {
  return getLaunchMode() === 'live' ? <LiveLanding /> : <WaitlistLanding />
}
