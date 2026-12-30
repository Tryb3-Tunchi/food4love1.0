import { CinematicHome } from '@/components/home/CinematicHome'
import { getLaunchMode, getLaunchTimestamp } from '@/lib/launchMode'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Food4Love | Find your people around a table',
  description:
    'Discover home cooks, connect with food lovers and plan meals together. Find professional chefs for private dinners and events.',
}

// The cinematic homepage is the front page in both launch modes. In pre-launch its join buttons
// lead to the waitlist section on the page (with the countdown); once live they open sign-up.
export default function LandingPage() {
  const mode = getLaunchMode()
  return (
    <CinematicHome
      mode={mode}
      launchAt={mode === 'prelaunch' ? getLaunchTimestamp() : null}
    />
  )
}
