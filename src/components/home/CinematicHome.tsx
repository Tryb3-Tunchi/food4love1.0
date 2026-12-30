'use client'

import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './cinematic-home.css'
import {
  HungerModeProvider,
  useHungerMode,
} from '@/components/providers/HungerModeProviders'
import { LaunchCountdown } from '@/components/landing/LaunchCountdown'
import {
  WaitlistForm,
  type WaitlistAudience,
} from '@/components/landing/WaitlistForm'
import { RotatingHeadline } from './RotatingHeadline'
import {
  CHAPTERS,
  DECO,
  FAQ,
  GHOSTS,
  HEADLINES,
  HEART_DISHES,
  HEART_DOTS,
  HEART_LETTERS,
  HERO_COPY,
  LEAVES,
  LOVER_STEPS,
  PEOPLE,
  PRELAUNCH_FAQ,
  RINGS,
  TABLE,
} from './homeContent'
import { Avatar, cx, PhoneScreens, Plate, type ScreenKind } from './HomeParts'
import { motionAllowed, startCinematic } from './cinematicMotion'

const useIsoLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect

// Runs while the HTML is parsed, before the first paint, so the cinematic layout is chosen
// without a visible jump. With reduced motion (or no JavaScript) the readable static page stays.
// It also applies a saved Hunger Mode (the app's dark theme, same storage key as
// HungerModeProvider) before paint, so a dark-theme visitor never sees a flash of the light page.
const MOTION_GATE = `(function(){try{var d=document.documentElement;d.setAttribute('data-f4lh-page','');if(!matchMedia('(prefers-reduced-motion: reduce)').matches)d.setAttribute('data-f4lh-motion','on');if(localStorage.getItem('f4l-hunger')==='true')d.classList.add('hunger','dark')}catch(e){}})()`

const Leaf = ({ c }: { c: string }) => (
  <svg className="leaf" viewBox="0 0 100 100" aria-hidden="true">
    <path d="M10 90C10 40 40 10 92 8 90 60 60 90 10 90Z" fill={c} />
    <path d="M18 82 80 20" stroke="#F3B33D" strokeWidth="3" />
  </svg>
)

const STILL_STEPS: Array<{ s: ScreenKind; h: string; p: string }> = [
  {
    s: 's-discover',
    h: 'Discover people through food.',
    p: 'Every profile leads with what someone cooks and loves to eat.',
  },
  {
    s: 's-match',
    h: 'Like someone. They decide.',
    p: 'A like sends a match request. When they accept, the chat opens.',
  },
  {
    s: 's-chat',
    h: 'Get to know each other.',
    p: 'Match and chat directly before planning a meal together.',
  },
  {
    s: 's-book',
    h: 'Plan the right experience.',
    p: 'Cook at your place, delivery or collection, with the full price shown before you send.',
  },
]

export type HomeMode = 'prelaunch' | 'live'

// Where a "join" button goes. In pre-launch every join button scrolls to the waitlist section
// on this page and preselects the audience; sign-up stays closed (the middleware still sends
// /signup to /waitlist). Once live, the same buttons open sign-up.
type Cta = { prelaunch: boolean; choose: (audience: WaitlistAudience) => void }

function JoinLink({
  cta,
  role,
  className,
  children,
}: {
  cta: Cta
  role: WaitlistAudience
  className?: string
  children: React.ReactNode
}) {
  if (cta.prelaunch)
    return (
      <a
        className={className}
        href="#waitlist"
        onClick={() => cta.choose(role)}
      >
        {children}
      </a>
    )
  return (
    <Link
      className={className}
      href={role === 'cook' ? '/signup?role=cook' : '/signup'}
    >
      {children}
    </Link>
  )
}

function JoinButtons({ cta }: { cta: Cta }) {
  return (
    <div className="cta">
      <JoinLink cta={cta} role="food_lover" className="btn p">
        Get started
      </JoinLink>
      <JoinLink cta={cta} role="cook" className="btn g">
        Start earning
      </JoinLink>
    </div>
  )
}

// Section links for narrow screens, where the inline links do not fit. A plain disclosure
// button: Escape, a link choice or a click elsewhere closes it.
const NAV_LINKS = [
  ['#food-lovers', 'Food lovers'],
  ['#home-cooks', 'Cooks'],
  ['#chefs', 'Chefs'],
  ['#faq', 'FAQ'],
] as const

function MenuButton() {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])
  return (
    <div className="mnu" ref={box}>
      <button
        ref={button}
        type="button"
        className="mnu-b"
        aria-expanded={open}
        aria-controls="f4lh-menu"
        aria-label="Menu"
        onClick={() => setOpen((o) => !o)}
      >
        <i aria-hidden="true" />
      </button>
      <div className="mnu-p" id="f4lh-menu" hidden={!open}>
        {NAV_LINKS.map(([href, label]) => (
          <a key={href} href={href} onClick={() => setOpen(false)}>
            {label}
          </a>
        ))}
        <Link className="mnu-si" href="/login">
          Sign in
        </Link>
      </div>
    </div>
  )
}

// The app's own theme switch (Hunger Mode = dark theme): same provider, storage and classes.
// Lives quietly in the footer.
function ThemeButton() {
  const { hungerMode, toggleHungerMode } = useHungerMode()
  return (
    <button
      type="button"
      className="thm"
      aria-pressed={hungerMode}
      aria-label="Hunger Mode (dark theme)"
      title={hungerMode ? 'Exit Hunger Mode' : 'Activate Hunger Mode'}
      onClick={toggleHungerMode}
    >
      <span aria-hidden="true">{hungerMode ? '\u{1F525}' : '\u{1F60B}'}</span>
      <span className="thm-l">Hunger Mode</span>
      <i aria-hidden="true" />
    </button>
  )
}

const SOCIALS = [
  {
    name: 'Instagram',
    href: 'https://www.instagram.com/getfood4love/',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    name: 'TikTok',
    href: 'https://www.tiktok.com/@getfood4love',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M16.6 2.5c.4 2.3 1.8 3.8 4.2 4v3.2a7.6 7.6 0 0 1-4.1-1.3v6.2c0 3.7-2.6 6.4-6.3 6.4a6 6 0 0 1-6.1-6.1c0-3.8 3.2-6.5 7.1-6v3.3c-1.8-.4-3.7.6-3.7 2.6 0 1.6 1.2 2.8 2.8 2.8 1.7 0 2.8-1.1 2.8-3.1V2.5h3.3Z"
        />
      </svg>
    ),
  },
  {
    name: 'Facebook',
    href: 'https://www.facebook.com/profile.php?id=61595843652747',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.8v3h2.6V21h3.1Z"
        />
      </svg>
    ),
  },
  {
    name: 'X',
    href: 'https://x.com/getfood4love',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.3L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8L17.8 3Zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5Z"
        />
      </svg>
    ),
  },
] as const

export function CinematicHome({
  mode = 'prelaunch',
  launchAt = null,
}: {
  mode?: HomeMode
  launchAt?: string | null
}) {
  return (
    <HungerModeProvider>
      <HomePage mode={mode} launchAt={launchAt} />
    </HungerModeProvider>
  )
}

function HomePage({
  mode,
  launchAt,
}: {
  mode: HomeMode
  launchAt: string | null
}) {
  const root = useRef<HTMLDivElement>(null)
  const prelaunch = mode === 'prelaunch'
  const [audience, setAudience] = useState<WaitlistAudience>('food_lover')
  const cta: Cta = { prelaunch, choose: setAudience }
  const faq = prelaunch ? [PRELAUNCH_FAQ, ...FAQ] : FAQ
  const { hungerMode } = useHungerMode()

  // Rebuilt when the theme changes, so the story picks the matching stage colours. The class on
  // <html> is the source of truth: the inline gate sets it before paint for returning visitors.
  useIsoLayoutEffect(() => {
    const el = root.current
    const html = document.documentElement
    html.setAttribute('data-f4lh-page', '')
    if (!el || !motionAllowed()) {
      html.removeAttribute('data-f4lh-motion')
      return () => html.removeAttribute('data-f4lh-page')
    }
    // Client-side navigation does not run the inline gate script, so set it here too.
    html.setAttribute('data-f4lh-motion', 'on')
    const stop = startCinematic(el, {
      dark: html.classList.contains('hunger'),
    })
    return () => {
      stop()
      html.removeAttribute('data-f4lh-motion')
      html.removeAttribute('data-f4lh-page')
    }
  }, [hungerMode])

  return (
    <div className="f4lh" ref={root}>
      <script dangerouslySetInnerHTML={{ __html: MOTION_GATE }} />
      <a className="skipk" href={prelaunch ? '#waitlist' : '#join'}>
        Skip to get started
      </a>

      <header className="top">
        <Link className="brand" href="/" aria-label="Food4Love home">
          <img
            className="m"
            src="/logo4lfood11.png"
            alt=""
            width={32}
            height={31}
          />
          <img
            className="w"
            src="/logo4food22.png"
            alt="Food4Love"
            width={118}
            height={42}
          />
        </Link>
        <nav aria-label="Main">
          {NAV_LINKS.map(([href, label]) => (
            <a key={href} className="wide" href={href}>
              {label}
            </a>
          ))}
          <Link className="si" href="/login">
            Sign in
          </Link>
          <JoinLink cta={cta} role="food_lover" className="p">
            Get started
          </JoinLink>
          <MenuButton />
        </nav>
      </header>

      <main id="main">
        {/* #how is the anchor for "How it works" in both the cinematic and the static layout */}
        <div id="how">
          {/* ================= the approved cinematic story ================= */}
          <section
            className="story"
            id="story"
            aria-label="How Food4Love works"
          >
            <div className="stage" id="stage">
              <div className="layer deco" id="deco" aria-hidden="true">
                {DECO.map((p, i) => (
                  <div
                    key={i}
                    className="d"
                    data-d={p.d}
                    style={{
                      left: `${p.x}%`,
                      top: `${p.y}%`,
                      width: p.s,
                      height: p.s,
                    }}
                  >
                    <div className="ph-in">
                      <Plate k={p.k} />
                    </div>
                  </div>
                ))}
                {LEAVES.map((l) => (
                  <div
                    key={l.c}
                    className="d"
                    data-d={l.d}
                    style={{ left: `${l.x}%`, top: `${l.y}%` }}
                  >
                    <div>
                      <Leaf c={l.c} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="layer" id="rings" aria-hidden="true">
                {RINGS.map(([x, y, s]) => (
                  <div
                    key={`${x}-${y}`}
                    className="orbit"
                    style={{
                      left: `${x}%`,
                      top: `${y}%`,
                      width: s,
                      height: s,
                      margin: -s / 2,
                    }}
                  />
                ))}
              </div>

              <div className="copy hero" id="cHero">
                <RotatingHeadline lines={HEADLINES} />
                <p>
                  {HERO_COPY[0]} <span className="long">{HERO_COPY[1]}</span>
                </p>
                <JoinButtons cta={cta} />
              </div>
              <div className="copy later" id="c1">
                <span className="pill">Discover</span>
                <h2>Discover people through food.</h2>
                <p>
                  Every profile leads with what someone cooks and loves to eat.
                  Swipe through home cooks and food lovers near you.
                </p>
              </div>
              <div className="copy later" id="c3">
                <span className="pill">Match</span>
                <h2>Like someone. They decide.</h2>
                <p>
                  A like sends a match request. When they accept, you are
                  matched and the chat opens.
                </p>
              </div>
              <div className="copy later" id="c4">
                <span className="pill">Chat</span>
                <h2>Get to know each other.</h2>
                <p>Match and chat directly before planning a meal together.</p>
              </div>
              <div className="copy later" id="c5">
                <span className="pill">Plan</span>
                <h2>Plan the right experience.</h2>
                <p>
                  Ask a cook to cook at your place, deliver, or let you collect.{' '}
                  <span className="long">
                    Choose the guests, mention allergies and see the full price
                    before you send the request.
                  </span>
                </p>
                <p className="note">
                  Cooks arrange their own delivery. Booking opens once a cook is
                  verified.
                </p>
              </div>

              <div className="layer" id="ghosts" aria-hidden="true">
                {GHOSTS.map((g) => (
                  <div
                    key={g.n}
                    className="ghost"
                    data-x={g.x}
                    data-y={g.y}
                    style={{ left: `${g.x}%`, top: `${g.y}%` }}
                  >
                    <div style={{ width: 40, height: 40 }}>
                      <Avatar
                        name={g.n}
                        i={g.i}
                        style={{ width: '100%', height: '100%' }}
                      />
                    </div>
                    <div>
                      <b>{g.n}</b>
                      <span>{g.t}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="phone" id="phone" aria-hidden="true">
                <PhoneScreens animated />
              </div>

              <div className="film" id="film" aria-hidden="true">
                <div className="tbl tblbg" id="tbl">
                  {TABLE.map((p, i) => (
                    <div
                      key={i}
                      className={cx('tp', p.hero && 'hero')}
                      style={{
                        left: `${p.x}%`,
                        top: `${p.y}%`,
                        width: `${p.s}vmin`,
                        height: `${p.s}vmin`,
                      }}
                    >
                      <Plate k={p.k} />
                      {p.who && (
                        <span className="tag">
                          <b>{p.who}</b> · {p.what}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              <div className="fg" id="fg1" aria-hidden="true">
                <Plate k="jollof" />
              </div>
              <div className="fg" id="fg2" aria-hidden="true">
                <Plate k="zobo" />
              </div>
              <div className="cap" id="cap1">
                <h2>Every profile starts at the table.</h2>
                <p>
                  See what people cook, what they crave and where they eat,
                  before anyone says a word.
                </p>
              </div>
              <div className="cap" id="cap2">
                <h2>Adaeze cooks ofe onugbu every Sunday.</h2>
                <p>
                  Tunde grills suya. Ifeoma&apos;s puff-puff never lasts. Food
                  is how they introduce themselves.
                </p>
              </div>

              <a className="skip" href="#cooks">
                Skip the story ↓
              </a>
              <div className="heart" id="heart" aria-hidden="true">
                {Array.from({ length: HEART_DOTS }, (_, i) =>
                  i % 3 === 0 ? (
                    <div key={i} className="dot p">
                      <Plate k={HEART_DISHES[i % 5]} small />
                    </div>
                  ) : (
                    <Avatar
                      key={i}
                      name={HEART_LETTERS[i % 10]}
                      i={i}
                      className="dot a av"
                    />
                  ),
                )}
                <img
                  className="mk"
                  id="mk"
                  src="/logo4lfood11.png"
                  alt=""
                  width={84}
                  height={83}
                />
              </div>
              <div className="fin" id="fin">
                <h2>Find your people around a table.</h2>
                <p>A more personal way to share good food.</p>
                <JoinButtons cta={cta} />
              </div>
            </div>
          </section>

          {/* static story: reduced motion or no JavaScript */}
          <section
            className="still"
            id="still"
            aria-label="How Food4Love works"
          >
            <div className="wrap">
              <div className="hero">
                <RotatingHeadline lines={HEADLINES} />
                <p>
                  {HERO_COPY[0]} <span className="long">{HERO_COPY[1]}</span>
                </p>
                <JoinButtons cta={cta} />
              </div>
              <div className="steps" id="steps">
                {STILL_STEPS.map((st) => (
                  <div className="st" key={st.s}>
                    <div className="mini" aria-hidden="true">
                      <PhoneScreens animated={false} only={st.s} />
                    </div>
                    <h2>{st.h}</h2>
                    <p>{st.p}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* ================= the people behind the plates (early) ================= */}
        <section className="sec people" id="cooks" aria-labelledby="pp-h">
          <div className="wrap">
            <div className="pp-head">
              <div>
                <p className="kick">The people behind the plates</p>
                <h2 className="h2" id="pp-h">
                  Real cooks. Real kitchens. Real food.
                </h2>
              </div>
              <p className="lede" style={{ maxWidth: '40ch' }}>
                Every meal on Food4Love starts with a person: a home cook with a
                family recipe, or a chef who brings dinner to you.
              </p>
            </div>
            <div className="pp-row">
              {PEOPLE.map((p) => (
                <figure className="pp" key={p.img}>
                  <div className="pp-photo">
                    <img
                      src={`/homepage/${p.img}-600.webp`}
                      srcSet={`/homepage/${p.img}-360.webp 360w, /homepage/${p.img}-600.webp 600w`}
                      sizes="(max-width:900px) 72vw, 25vw"
                      width={600}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      alt={p.alt}
                    />
                  </div>
                  <div className="pp-dish" aria-hidden="true">
                    <Plate k={p.dish} small lazy />
                  </div>
                  <figcaption>
                    <b>{p.title}</b>
                    <span>{p.line}</span>
                    <span
                      className={cx(
                        'role-tag',
                        p.role.startsWith('Pro') && 'chef',
                      )}
                    >
                      {p.role}
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
            <p className="xdisc">
              Illustrative portraits, not Food4Love members.
            </p>
          </div>
        </section>

        {/* ================= three ways (navigation hub) ================= */}
        <section className="sec ways" id="ways" aria-labelledby="ways-h">
          <div className="wrap">
            <h2 className="h2" id="ways-h">
              Three ways to the same table.
            </h2>
            <div className="grid">
              <div className="w">
                <div className="ic">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M12 21s-7.5-4.6-9.5-9.2C1.2 8.6 3.3 5 6.8 5c2.1 0 3.6 1.1 5.2 3 1.6-1.9 3.1-3 5.2-3 3.5 0 5.6 3.6 4.3 6.8C19.5 16.4 12 21 12 21Z" />
                  </svg>
                </div>
                <h3>Food lovers</h3>
                <p>
                  Find home cooks and people nearby who love the meals and
                  traditions you do.
                </p>
                <a href="#food-lovers">See how it works →</a>
              </div>
              <div className="w">
                <div className="ic">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M6 13.9A4 4 0 0 1 7 6a5 5 0 0 1 10 0 4 4 0 0 1 1 7.9V20H6Z" />
                    <path d="M6 17h12" />
                  </svg>
                </div>
                <h3>Home cooks</h3>
                <p>
                  No professional training needed. Share the dishes you&apos;re
                  known for and take bookings once you&apos;re verified.
                </p>
                <a href="#home-cooks">See how cooks earn →</a>
              </div>
              <div className="w">
                <div className="ic">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M3 11h18M5 11a7 7 0 0 1 14 0M12 4V2M4 15h16l-2 5H6z" />
                  </svg>
                </div>
                <h3>Professional chefs</h3>
                <p>
                  Offer private dinners, celebrations and events through the
                  same verified cook account.
                </p>
                <a href="#chefs">Private dining →</a>
              </div>
            </div>
          </div>
        </section>

        {/* ================= food lovers ================= */}
        <section
          className="sec lovers tblbg"
          id="food-lovers"
          aria-labelledby="lv-h"
        >
          <div className="wrap dark">
            <p className="kick">For food lovers</p>
            <h2 className="h2" id="lv-h" style={{ color: '#fff' }}>
              From a craving to a seat at the table.
            </h2>
            <p className="lede">
              Discover cooks, connect with them, then book the meal. Four steps,
              all in the app.
            </p>
            <ol className="lv-steps">
              {LOVER_STEPS.map((s, i) => (
                <li className="lv" key={s.tag}>
                  <div className="lv-plate" aria-hidden="true">
                    <Plate k={s.dish} lazy />
                  </div>
                  <div className="lv-card">
                    <span className="st-n">
                      {i + 1}. {s.tag}
                    </span>
                    <h3>{s.title}</h3>
                    <p>{s.copy}</p>
                    {i === 0 && (
                      <div className="ui-chip">
                        <Avatar name="Kemi" i={3} className="mav" />
                        <div>
                          <b>Kemi A.</b>
                          <small>Food lover · jollof, small chops</small>
                        </div>
                        <i className="hrt" aria-hidden="true">
                          ♥
                        </i>
                      </div>
                    )}
                    {i === 1 && (
                      <div className="ui-chip ok">
                        <Avatar name="Adaeze" i={0} className="mav" />
                        <div>
                          <b>Adaeze accepted</b>
                          <small>You can now say hi</small>
                        </div>
                        <em>Say hi</em>
                      </div>
                    )}
                    {i === 2 && (
                      <div className="svc" aria-label="Service options">
                        <span>Cook at my place</span>
                        <span>Delivery</span>
                        <span>I will collect it</span>
                      </div>
                    )}
                    {i === 3 && (
                      <div className="ui-status">
                        <b>Booking request sent</b>
                        <small>
                          Cook at my place · 6 guests · no shellfish
                        </small>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <div className="lv-cta">
              <JoinLink cta={cta} role="food_lover" className="btn p">
                Get started
              </JoinLink>
            </div>
          </div>
        </section>

        {/* ================= home cooks: 3D cook-side phone ================= */}
        <section className="xs earn" id="home-cooks" aria-labelledby="er-h">
          <div className="pin er-pin">
            <div className="xst er-st">
              <div className="er-deco" aria-hidden="true">
                <div className="er-photo">
                  <img
                    src="/homepage/cook-suya-600.webp"
                    width={600}
                    height={600}
                    alt=""
                    loading="lazy"
                  />
                </div>
                <div className="er-dish d1">
                  <Plate k="suya" lazy />
                </div>
                <div className="er-dish d2">
                  <Plate k="puff" lazy />
                </div>
                <div className="er-dish d3">
                  <Plate k="zobo" small lazy />
                </div>
              </div>
              <div className="er-head">
                <p className="kick">For home cooks</p>
                <h2 className="h2" id="er-h">
                  Your kitchen. Your table. Your bookings.
                </h2>
              </div>
              <div className="er-steps">
                <div className="er-step">
                  <h3>Create your cook profile</h3>
                  <p>
                    No professional training needed. Tell people what you cook,
                    where you are and the dishes you&apos;re known for.
                  </p>
                </div>
                <div className="er-step">
                  <h3>Showcase your dishes</h3>
                  <p>
                    Add dishes with photos and prices so food lovers know
                    exactly what to ask for.
                  </p>
                </div>
                <div className="er-step">
                  <h3>Get verified</h3>
                  <p>
                    Submit a valid ID (NIN, BVN, passport or driver&apos;s
                    licence) and a short face video. Once our team approves
                    them, you can accept bookings.
                  </p>
                </div>
                <div className="er-step">
                  <h3>Accept the bookings you want</h3>
                  <p>
                    Each request shows the date, guests, service type and
                    allergies. You accept or decline.
                  </p>
                </div>
                <div className="er-step">
                  <h3>Earn from completed bookings</h3>
                  <p>
                    You set your dish prices and earn from the bookings you
                    accept, paid through Food4Love.{' '}
                    <em className="tbc">
                      Fees and payout timing will be published before launch.
                    </em>
                  </p>
                </div>
              </div>
              <div className="cphone" id="cphone" aria-hidden="true">
                <div className="frame">
                  <div className="screen">
                    <div className="status">
                      <span>9:41</span>
                      <span className="island" />
                      <span className="bat" />
                    </div>
                    <div className="cs" data-c="0">
                      <div className="cs-cover tblbg">
                        <span className="cs-pl">
                          <Plate k="soup" small lazy />
                        </span>
                      </div>
                      <div className="cs-prof">
                        <Avatar name="Adaeze" i={0} className="mav big" />
                        <b>Adaeze O.</b>
                        <small>Home cook · Yaba, Lagos</small>
                        <p>
                          Sunday pots of ofe onugbu, egusi and pepper soup,
                          cooked the way my mother taught me.
                        </p>
                        <div className="chips2">
                          <span>Igbo</span>
                          <span>Soups</span>
                          <span>Swallow</span>
                        </div>
                      </div>
                    </div>
                    <div className="cs" data-c="1">
                      <div className="cs-bar">
                        <b>Your dishes</b>
                        <span>3 dishes</span>
                      </div>
                      <div className="cs-grid">
                        <div>
                          <span>
                            <Plate k="soup" small lazy />
                          </span>
                          <b>Ofe onugbu</b>
                          <small>₦6,500</small>
                        </div>
                        <div>
                          <span>
                            <Plate k="pepper" small lazy />
                          </span>
                          <b>Pepper soup</b>
                          <small>₦5,000</small>
                        </div>
                        <div>
                          <span>
                            <Plate k="puff" small lazy />
                          </span>
                          <b>Puff-puff</b>
                          <small>₦3,000</small>
                        </div>
                        <div className="add">+ Add a dish</div>
                      </div>
                    </div>
                    <div className="cs" data-c="2">
                      <div className="cs-bar">
                        <b>Verification</b>
                        <span>Required to take bookings</span>
                      </div>
                      <ul className="cs-check">
                        <li>Valid ID uploaded</li>
                        <li>Face video recorded</li>
                        <li>Checked by the Food4Love team</li>
                      </ul>
                      <div className="cs-badge">
                        ✓ Verified · You can accept bookings
                      </div>
                    </div>
                    <div className="cs" data-c="3">
                      <div className="cs-bar">
                        <b>Requests</b>
                        <span>1 new</span>
                      </div>
                      <div className="cs-req">
                        <small>New booking request</small>
                        <b>Ofe onugbu for 6</b>
                        <span>Saturday · 7:00 pm · Cook at my place</span>
                        <span className="it">
                          &quot;No shellfish, please.&quot;
                        </span>
                        <div>
                          <i className="dec">Decline</i>
                          <i className="acc">Accept</i>
                        </div>
                      </div>
                    </div>
                    <div className="cs" data-c="4">
                      <div className="cs-bar">
                        <b>Bookings</b>
                        <span>This month</span>
                      </div>
                      <div className="cs-done">
                        <span className="pill2">Completed</span>
                        <b>Dinner for 6 · Saturday</b>
                        <small>Paid through Food4Love</small>
                      </div>
                      <div className="cs-done muted">
                        <span className="pill2 blue">Confirmed</span>
                        <b>Suya platter · Friday</b>
                        <small>Paid · upcoming</small>
                      </div>
                      <p className="cs-note">
                        Payout details will be confirmed before launch.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="er-cta">
                <JoinLink cta={cta} role="cook" className="btn p">
                  Become a cook
                </JoinLink>
              </div>
            </div>
          </div>
        </section>

        {/* ================= professional chefs ================= */}
        <section className="sec chefs" id="chefs" aria-labelledby="cf-h">
          <div className="wrap cf-grid">
            <div className="cf-media" aria-hidden="true">
              <div className="cf-a">
                <img
                  src="/homepage/chef-private-600.webp"
                  width={600}
                  height={600}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="cf-b">
                <img
                  src="/homepage/dining-1000.webp"
                  width={1000}
                  height={563}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>
            <div>
              <p className="kick">For professional chefs</p>
              <h2 className="h2" id="cf-h">
                Private dining, brought to the table.
              </h2>
              <p className="lede">
                Trained and working chefs join through the same cook sign-up and
                use Food4Love for private dinners, celebrations and events.
              </p>
              <ul className="cf-list">
                <li>
                  <i aria-hidden="true">1</i>
                  <div>
                    <b>A profile for your menu and experience</b>
                    <span>
                      Show your plated dishes and prices, and describe your
                      training in your own words. Verification confirms your
                      identity, not culinary certificates.
                    </span>
                  </div>
                </li>
                <li>
                  <i aria-hidden="true">2</i>
                  <div>
                    <b>Earn from private bookings</b>
                    <span>
                      Take requests to cook in someone&apos;s home for a dinner
                      or party, or offer delivery or collection.
                    </span>
                  </div>
                </li>
                <li>
                  <i aria-hidden="true">3</i>
                  <div>
                    <b>Every detail up front</b>
                    <span>
                      Each request shows the date, number of guests and
                      allergies before you accept.
                    </span>
                  </div>
                </li>
              </ul>
              <div className="cf-cta">
                <JoinLink cta={cta} role="cook" className="btn p">
                  Join as a chef
                </JoinLink>
              </div>
            </div>
          </div>
        </section>

        {/* ================= trust and safety ================= */}
        <section className="sec trust" id="trust" aria-labelledby="tr-h">
          <div className="wrap">
            <p className="kick">Trust and safety</p>
            <h2 className="h2" id="tr-h">
              Know who&apos;s cooking before you book.
            </h2>
            <div className="tr-grid">
              {[
                [
                  'Cooks verify their identity',
                  'A valid ID and a short face video, reviewed by our team before a cook can accept bookings.',
                ],
                [
                  'Match before you message',
                  'The chat opens only when both of you agree. Nobody can message you out of the blue.',
                ],
                [
                  'You choose every booking',
                  'Requests show the date, guests, service type and allergies. Cooks accept or decline.',
                ],
                [
                  'The price comes first',
                  'Food lovers see the full price, including the service fee, before sending a request.',
                ],
                [
                  'Report and get help',
                  'Report any profile, post or message, privately. Support is available in the app.',
                ],
                [
                  'For adults only',
                  'Food4Love is for people aged 18 and over.',
                ],
              ].map(([h, p]) => (
                <div className="tr" key={h}>
                  <div className="ic" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M12 3 4 6v6c0 4.4 3.4 8.3 8 9 4.6-.7 8-4.6 8-9V6Z" />
                      <path d="m9 12 2 2 4-4" />
                    </svg>
                  </div>
                  <h3>{h}</h3>
                  <p>{p}</p>
                </div>
              ))}
            </div>
            <p className="tr-note">
              A Verified badge confirms a cook&apos;s identity. It does not mean
              we have inspected a kitchen, tested food or checked
              qualifications. Read our{' '}
              <Link href="/safety">safety guidelines</Link>.
            </p>
          </div>
        </section>

        {/* ================= why Food4Love ================= */}
        <section className="why" id="why" aria-labelledby="why-h">
          <div className="why-photo" aria-hidden="true">
            <picture>
              <source
                media="(max-width:767px)"
                srcSet="/homepage/dining-portrait-760.webp"
              />
              <img
                src="/homepage/dining-1600.webp"
                width={1600}
                height={900}
                alt=""
                loading="lazy"
                decoding="async"
              />
            </picture>
          </div>
          <div className="why-shade" />
          <div className="wrap dark">
            <p className="kick">Why Food4Love</p>
            <h2 className="h2" id="why-h">
              Good food tastes better when you know who made it.
            </h2>
            <div className="why-cols">
              <div className="why-col">
                <h3>For food lovers</h3>
                <ul>
                  <li>
                    <b>Real home cooking nearby</b>
                    <span>
                      Discover cooks around you and the dishes they&apos;re
                      proud of.
                    </span>
                  </li>
                  <li>
                    <b>Know them before you book</b>
                    <span>
                      Match and chat first, then plan the meal together.
                    </span>
                  </li>
                </ul>
              </div>
              <div className="why-col">
                <h3>For cooks and chefs</h3>
                <ul>
                  <li>
                    <b>Your food, your profile</b>
                    <span>
                      Show the dishes you&apos;re known for, in your own words.
                    </span>
                  </li>
                  <li>
                    <b>Requests on your terms</b>
                    <span>
                      Accept the bookings that suit you and decline the rest.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ================= FAQ ================= */}
        <section className="sec faq" id="faq" aria-labelledby="faq-h">
          <div className="wrap faq-grid">
            <div>
              <p className="kick">Questions</p>
              <h2 className="h2" id="faq-h">
                Good to know.
              </h2>
              <p className="lede">
                Can&apos;t find your answer? Message support from the app once
                you&apos;ve joined.
              </p>
            </div>
            <div className="faq-list">
              {faq.map((f) => (
                <details key={f.q}>
                  <summary>
                    {f.q}
                    <i aria-hidden="true">+</i>
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ================= sign-up: the waitlist in pre-launch, sign-up once live ================= */}
        <section
          className={cx('xs signup', prelaunch && 'wl')}
          id={prelaunch ? 'waitlist' : 'join'}
          aria-labelledby="su-h"
        >
          <div className="su-float" aria-hidden="true">
            {(
              ['jollof', 'soup', 'suya', 'puff', 'zobo', 'pepper'] as const
            ).map((k) => (
              <span key={k}>
                <Plate k={k} small lazy />
              </span>
            ))}
          </div>
          {prelaunch ? (
            <div className="su-wrap wl-grid">
              <div className="wl-copy">
                <img
                  className="su-mark"
                  src="/logo4lfood11.png"
                  alt=""
                  width={84}
                  height={83}
                />
                <h2 id="su-h">Pull up a chair.</h2>
                <p className="su-lede">
                  Food4Love is opening soon. Join the waitlist for launch news
                  and be among the first to find your people around a table.
                </p>
                <div className="wl-count">
                  <LaunchCountdown launchAt={launchAt} />
                </div>
                <p className="su-in">
                  Already a member? <Link href="/login">Sign in</Link>
                </p>
              </div>
              <div className="wl-form">
                <WaitlistForm
                  audience={audience}
                  onAudienceChange={setAudience}
                />
              </div>
            </div>
          ) : (
            <div className="su-wrap">
              <img
                className="su-mark"
                src="/logo4lfood11.png"
                alt=""
                width={84}
                height={83}
              />
              <h2 id="su-h">Pull up a chair.</h2>
              <p className="su-lede">
                Join Food4Love and find your people around a table.
              </p>
              <div className="su-roles">
                <Link className="role" href="/signup">
                  <span className="role-img">
                    <img
                      src="/homepage/dining-1000.webp"
                      width={1000}
                      height={563}
                      loading="lazy"
                      alt=""
                    />
                  </span>
                  <span className="role-txt">
                    <b>I&apos;m a food lover</b>
                    <small>Discover cooks, match, chat and book meals.</small>
                    <em>Join as a food lover →</em>
                  </span>
                </Link>
                <Link className="role" href="/signup?role=cook">
                  <span className="role-img">
                    <img
                      src="/homepage/cook-jollof-600.webp"
                      width={600}
                      height={600}
                      loading="lazy"
                      alt=""
                    />
                  </span>
                  <span className="role-txt">
                    <b>I&apos;m a cook or chef</b>
                    <small>
                      Share your food and take bookings once verified.
                    </small>
                    <em>Join as a cook →</em>
                  </span>
                </Link>
              </div>
              <p className="su-in">
                Already have an account? <Link href="/login">Sign in</Link>
              </p>
            </div>
          )}
        </section>
      </main>

      <footer className="xfoot">
        <div className="xf-grid">
          <div className="xf-brand">
            <Link className="brand" href="/" aria-label="Food4Love home">
              <img
                className="m"
                src="/logo4lfood11.png"
                alt=""
                width={32}
                height={31}
              />
              <img
                className="w brand-w"
                src="/logo4food22.png"
                alt="Food4Love"
                width={118}
                height={42}
              />
            </Link>
            <p>
              Discover home cooks, professional chefs and food lovers near you.
              Match, chat and plan a meal together.
            </p>
            <div className="xf-cta">
              <JoinLink cta={cta} role="food_lover" className="btn p">
                Get started
              </JoinLink>
              <Link className="btn xf-g" href="/login">
                Sign in
              </Link>
            </div>
          </div>
          <nav aria-label="Explore">
            <h3>Explore</h3>
            <a href="#how">How it works</a>
            <a href="#food-lovers">For food lovers</a>
            <a href="#home-cooks">For home cooks</a>
            <a href="#chefs">For chefs</a>
            <a href="#trust">Trust and safety</a>
            <a href="#faq">FAQ</a>
          </nav>
          <nav aria-label="Join">
            <h3>Get started</h3>
            <JoinLink cta={cta} role="food_lover">
              For food lovers
            </JoinLink>
            <JoinLink cta={cta} role="cook">
              For cooks and chefs
            </JoinLink>
            <Link href="/login">Sign in</Link>
          </nav>
          <nav aria-label="Legal">
            <h3>Legal</h3>
            <Link href="/terms">Terms of Service</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/cookies">Cookie Policy</Link>
            <Link href="/community-guidelines">Community Guidelines</Link>
            <Link href="/safety">Safety</Link>
          </nav>
          <div>
            <h3>Follow us</h3>
            <div className="xf-social">
              {SOCIALS.map((x) => (
                <a
                  key={x.name}
                  href={x.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Food4Love on ${x.name} (opens in a new tab)`}
                >
                  {x.icon}
                </a>
              ))}
            </div>
            <span className="xf-help">Support is available in the app.</span>
          </div>
        </div>
        <div className="xf-bottom">
          <span>© {new Date().getFullYear()} Food4Love</span>
          <span>A more personal way to share good food.</span>
          <ThemeButton />
        </div>
      </footer>

      <nav className="rail" id="rail" aria-label="Story chapters">
        {CHAPTERS.map(([l, n]) => (
          <button type="button" key={l} data-l={l}>
            <span>{n}</span>
            <i />
          </button>
        ))}
      </nav>
    </div>
  )
}
