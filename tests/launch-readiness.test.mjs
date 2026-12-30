import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getLaunchMode, getLaunchTimestamp } from '../src/lib/launchMode.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(join(root, path), 'utf8')

test('launch mode defaults safely to prelaunch and opens live only when configured', () => {
  assert.equal(getLaunchMode(''), 'prelaunch')
  assert.equal(getLaunchMode('anything-else'), 'prelaunch')
  assert.equal(getLaunchMode('LIVE'), 'live')
  const middleware = read('src/middleware.ts')
  assert.match(middleware, /getLaunchMode\(\) === 'prelaunch'/)
  assert.match(
    middleware,
    /request\.nextUrl\.pathname\.startsWith\('\/signup'\)/,
  )
  // The homepage is public in pre-launch: only sign-up is sent to the waitlist.
  assert.doesNotMatch(middleware, /pathname === '\/'/)
  const page = read('src/app/(marketing)/page.tsx')
  assert.match(page, /<CinematicHome/)
  assert.match(page, /getLaunchMode\(\)/)
  assert.match(page, /getLaunchTimestamp\(\)/)
  assert.match(read('.env.example'), /FOOD4LOVE_LAUNCH_MODE=prelaunch/)
})

test('countdown requires an owner-set absolute timestamp and never invents a date', () => {
  assert.equal(getLaunchTimestamp(''), null)
  assert.equal(getLaunchTimestamp('2026-12-28'), null)
  assert.equal(getLaunchTimestamp('not-a-date'), null)
  assert.equal(getLaunchTimestamp('2027-02-31T12:30:00Z'), null)
  assert.equal(
    getLaunchTimestamp('2027-01-15T12:30:00Z'),
    '2027-01-15T12:30:00.000Z',
  )
  const component = read('src/components/landing/LaunchCountdown.tsx')
  assert.match(component, /Launch date will be announced/)
  assert.match(component, /window\.setInterval\(tick, 1000\)/)
  assert.match(component, /window\.clearInterval\(timer\)/)
  assert.match(component, /days.*hours.*minutes.*seconds/s)
  assert.match(
    read('src/app/(marketing)/waitlist/page.tsx'),
    /getLaunchTimestamp\(\)/,
  )
})

test('live homepage explains actual Food4Love model and preserves the waitlist', () => {
  const landing = read('src/components/landing/LiveLanding.tsx')
  assert.match(landing, /home cooks/i)
  assert.match(landing, /professional chefs/i)
  assert.match(landing, /\/signup\?role=cook/)
  assert.match(landing, /\/waitlist/)
  assert.doesNotMatch(landing, /2,400|4\.9|24 min|verified home chefs/i)
})

test('pre-launch homepage reuses the waitlist form and countdown and keeps sign-up closed', () => {
  const home = read('src/components/home/CinematicHome.tsx')
  assert.match(home, /<WaitlistForm/)
  assert.match(home, /<LaunchCountdown launchAt=\{launchAt\}/)
  assert.match(home, /id=\{prelaunch \? 'waitlist' : 'join'\}/)
  const form = read('src/components/landing/WaitlistForm.tsx')
  assert.match(form, /fetch\('\/api\/waitlist'/)
  assert.match(
    read('src/components/landing/WaitlistLanding.tsx'),
    /<WaitlistForm \/>/,
  )
  assert.doesNotMatch(home, /2,400|4\.9 rating|verified home chefs|guarantee/i)
})
