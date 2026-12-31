import { CinematicHome } from '@/components/home/CinematicHome'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Food4Love | Find your people around a table',
  description:
    'Discover home cooks, connect with food lovers and plan meals together. Find professional chefs for private dinners and events.',
}

export default function LandingPage() {
  return <CinematicHome />
}
