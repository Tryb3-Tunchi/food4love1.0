import { notFound } from 'next/navigation'
import { PushJourneySimulator } from './PushJourneySimulator'

// DEVELOPMENT ONLY. Mounts the REAL notification settings (real hook, real panel, real activation
// code) with the phone's permission, push service and server SIMULATED, so the whole "enable ->
// leave to settings -> come back" journey can be driven and screenshotted in a browser.
// Production builds answer 404: nothing here is reachable on the live site.
export const dynamic = 'force-dynamic'

export default function PushJourneyPage() {
  if (process.env.NODE_ENV === 'production') notFound()
  return <PushJourneySimulator />
}
