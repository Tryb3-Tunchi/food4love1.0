import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { CHAPTERS, CHAT, HEART_DOTS } from './homeContent'

/** Cinematic mode runs only when the visitor has not asked for reduced motion. */
export function motionAllowed(): boolean {
  if (typeof window === 'undefined') return false
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Builds every scroll-driven timeline of the homepage inside `root`.
 * Ported from the approved prototype: one scrubbed timeline over a CSS-sticky stage for the story,
 * then lighter, mostly unpinned motion for the sections below it.
 * Returns a cleanup that removes every tween, ScrollTrigger and listener it created.
 *
 * Rules kept from the prototype (they fixed real bugs there):
 * - fromTo() everywhere with invalidateOnRefresh, never from(): from() re-records its own hidden
 *   start as the end value on refresh and leaves elements invisible.
 * - Centre with xPercent/yPercent so x/y stay free for the timeline.
 * - CSS sticky pins the stage; ScrollTrigger never pins as well.
 */
// The story's background colour for each chapter. Hunger Mode (the app's dark theme) uses dark
// equivalents so light text stays readable; the table and the finale are already dark.
const STAGE_LIGHT = {
  table: '#140E0A',
  match: '#F9DDD3',
  chat: '#EFF7EA',
  book: '#FFF3E6',
  finale: '#234F33',
}
const STAGE_DARK = {
  table: '#140E0A',
  match: '#2E1B16',
  chat: '#14231A',
  book: '#211714',
  finale: '#234F33',
}

export function startCinematic(
  root: HTMLElement,
  { dark = false }: { dark?: boolean } = {},
): () => void {
  const BG = dark ? STAGE_DARK : STAGE_LIGHT
  gsap.registerPlugin(ScrollTrigger)
  ScrollTrigger.config({ ignoreMobileResize: true })

  const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
    root.querySelector<T>(`#${id}`)!
  const stage = $('stage')
  const phone = $('phone')
  const film = $('film')
  const tbl = $('tbl')
  const railEl = $('rail')
  const W = () => stage.clientWidth
  const H = () => stage.clientHeight

  // the card's table photo is drawn at the exact size the full-screen table starts at,
  // so the card opens into the scene without a jump
  const sizeTbl = () => {
    tbl.style.width = `${W()}px`
    tbl.style.height = `${H()}px`
    tbl.style.margin = `${-H() / 2}px 0 0 ${-W() / 2}px`
    const f = 210 / (Math.min(W(), H()) * 0.46)
    root.querySelectorAll<HTMLElement>('.card .ctb').forEach((c) => {
      c.style.width = `${W() * f}px`
      c.style.height = `${H() * f}px`
    })
  }
  sizeTbl()
  ScrollTrigger.addEventListener('refreshInit', sizeTbl)

  let railClick: ((e: MouseEvent) => void) | null = null

  const ctx = gsap.context(() => {
    gsap.set(['.deco .d', '.ghost', '#tbl .tp', '.cap', '#fin', '#mk'], {
      xPercent: -50,
      yPercent: (_i: number, el: Element) =>
        el.matches('.cap,#fin') ? 0 : -50,
    })

    const mm = gsap.matchMedia()
    mm.add(
      { desk: '(min-width:768px)', mob: '(max-width:767px)' },
      (c) => {
        const desk = Boolean(c.conditions?.desk)
        storyTimeline(desk)
        sectionMotion(desk)
      },
      root,
    )

    // chapter rail belongs to the story only
    const rt = ScrollTrigger.create({
      trigger: '#story',
      start: 'top bottom',
      end: 'bottom 60%',
      onToggle: (s) => railEl.classList.toggle('off', !s.isActive),
      onRefresh: (s) => railEl.classList.toggle('off', !s.isActive),
    })
    railEl.classList.toggle('off', !rt.isActive)
  }, root)

  function storyTimeline(desk: boolean) {
    gsap.set('.copy', { yPercent: desk ? -50 : 0 })
    const s0 = () =>
      desk ? Math.min(1, (H() - 120) / 620) : Math.min(0.74, (H() * 0.56) / 620)
    const py = () => (desk ? 22 : H() * 0.17)
    const xr = () => (desk ? W() * 0.21 : 0)
    const P = () => Math.min(W(), H()) * 0.46
    const rect =
      (
        px: () => number,
        k: 'left' | 'top' | 'width' | 'height' | 'borderRadius',
      ) =>
      () => {
        const s = s0()
        const cx = W() / 2 + px()
        const cy = H() / 2 + py()
        return {
          left: cx - 128 * s,
          top: cy - 236 * s,
          width: 256 * s,
          height: 416 * s,
          borderRadius: 22 * s,
        }[k]
      }
    const R = (px: () => number) => ({
      left: rect(px, 'left'),
      top: rect(px, 'top'),
      width: rect(px, 'width'),
      height: rect(px, 'height'),
      borderRadius: rect(px, 'borderRadius'),
    })
    const zero = () => 0
    const k0 = () => (210 * s0()) / P()
    const q = (s: string) => gsap.utils.toArray<HTMLElement>(s, root)
    const cards = q('#deck .card')
    const decoEls = q('#deco .d')
    const ghostEls = q('.ghost')
    const tps = q('#tbl .tp')
    const tags = q('#tbl .tag')
    const bubs = q('#msgs .bub')
    const dots = q('#heart .dot')

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: '#story',
        start: 'top top',
        end: 'bottom bottom',
        scrub: 0.8,
        invalidateOnRefresh: true,
      },
      onUpdate: () => rail(),
    })
    const inn = (el: gsap.TweenTarget, t: number, d = 3) =>
      tl.fromTo(
        el,
        { autoAlpha: 0, y: 40 },
        { autoAlpha: 1, y: 0, duration: d, ease: 'power2.out' },
        t,
      )
    const out = (el: gsap.TweenTarget, t: number, d = 2) =>
      tl.to(el, { autoAlpha: 0, y: -40, duration: d, ease: 'power2.in' }, t)
    const pulse = (el: gsap.TweenTarget, t: number, s = 1.2) => {
      tl.to(el, { scale: s, duration: 0.7, ease: 'power2.out' }, t)
      tl.to(el, { scale: 1, duration: 0.9, ease: 'power2.inOut' }, t + 0.7)
    }

    /* hero -> discover */
    tl.addLabel('hero', 0)
    tl.fromTo(
      phone,
      {
        x: () => (desk ? W() * 0.21 : 0),
        y: () => (desk ? py() : H() * 0.34),
        scale: s0,
        rotationY: desk ? -26 : 0,
        rotationX: desk ? 12 : 8,
        rotationZ: desk ? -8 : -4,
      },
      {
        x: () => (desk ? W() * 0.19 : 0),
        y: py,
        rotationY: 0,
        rotationX: 0,
        rotationZ: 0,
        duration: 8,
        ease: 'power2.inOut',
      },
      0,
    )
    out('#cHero', 0, 5)
    tl.to(
      decoEls,
      {
        y: (_i, el) => -H() * Number(el.dataset.d) * 0.55,
        rotation: (i) => (i % 2 ? 40 : -30),
        duration: 20,
      },
      0,
    )
    tl.to(decoEls, { autoAlpha: 0, duration: 3 }, 18)
    if (desk)
      tl.to(
        ghostEls,
        {
          x: (_i, el) =>
            W() / 2 + W() * 0.19 - (W() * Number(el.dataset.x)) / 100,
          y: (_i, el) => H() / 2 + py() - (H() * Number(el.dataset.y)) / 100,
          scale: 0.2,
          autoAlpha: 0,
          duration: 5,
          stagger: 0.6,
          ease: 'power2.in',
        },
        2,
      )
    tl.addLabel('discover', 6)
    inn('#c1', 6)
    tl.to(
      cards[0],
      { x: -330, rotation: -18, duration: 4, ease: 'power2.in' },
      10,
    )
    pulse('#aX', 9.6)
    tl.fromTo(
      cards[1],
      { scale: 0.94, y: 14 },
      { scale: 1, y: 0, duration: 3 },
      12,
    )
    tl.fromTo(
      cards[2],
      { scale: 0.88, y: 28 },
      { scale: 0.94, y: 14, duration: 3 },
      12,
    )
    out('#c1', 16.5)
    tl.to(phone, { x: 0, duration: 3.5, ease: 'power2.inOut' }, 16.5)

    /* the table: card opens into a full-screen scene */
    tl.addLabel('table', 20)
    tl.fromTo(
      film,
      { ...R(zero), autoAlpha: 0 },
      { autoAlpha: 1, duration: 1 },
      20,
    )
    tl.fromTo(
      tbl,
      { scale: k0 },
      { scale: 1, duration: 11, ease: 'power2.inOut' },
      21,
    )
    tl.to(
      film,
      {
        left: 0,
        top: 0,
        width: W,
        height: H,
        borderRadius: 0,
        duration: 11,
        ease: 'power2.inOut',
      },
      21,
    )
    tl.to(phone, { scale: () => s0() * 0.85, autoAlpha: 0, duration: 3 }, 22)
    tl.to(stage, { backgroundColor: BG.table, duration: 2.5 }, 21)
    tl.fromTo(
      tps.slice(1),
      {
        x: (i) => [-1, 1, -1, 1, -1, 1][i] * W() * 0.25,
        y: (i) => [-1, -1, 1, 1, 1, -1][i] * H() * 0.2,
        rotation: (i) => (i % 2 ? 50 : -50),
        autoAlpha: 0,
      },
      {
        x: 0,
        y: 0,
        rotation: 0,
        autoAlpha: 1,
        duration: 6,
        stagger: 0.7,
        ease: 'power3.out',
      },
      25,
    )
    tl.fromTo(
      '#fg1',
      { x: () => W() * 0.05, y: () => H() * 1.1, scale: 0.8, autoAlpha: 1 },
      { x: () => -W() * 0.05, y: () => -H() * 0.9, scale: 1.7, duration: 15 },
      24,
    )
    tl.fromTo(
      '#fg2',
      { x: () => W() * 0.86, y: () => H() * 1.2, scale: 0.7, autoAlpha: 1 },
      { x: () => W() * 0.92, y: () => -H() * 0.6, scale: 1.5, duration: 17 },
      27,
    )
    tl.to(tbl, { rotation: -4, duration: 20 }, 24)
    inn('#cap1', 30)
    out('#cap1', 36.5, 1.5)
    tl.fromTo(
      tags,
      { autoAlpha: 0 },
      { autoAlpha: 1, stagger: 0.4, duration: 1.5 },
      33,
    )
    inn('#cap2', 38.5)
    out('#cap2', 43, 1.5)

    /* table closes back into the card */
    tl.set(phone, { x: xr, y: py, scale: () => s0() * 0.92 }, 40)
    tl.to(tags, { autoAlpha: 0, duration: 1.5 }, 43)
    tl.to(film, { ...R(xr), duration: 8, ease: 'power2.inOut' }, 44)
    tl.to(
      tbl,
      { scale: k0, rotation: 0, duration: 8, ease: 'power2.inOut' },
      44,
    )
    tl.to(stage, { backgroundColor: BG.match, duration: 5 }, 46)
    tl.to('#rings .orbit', { autoAlpha: 1, duration: 4 }, 47)
    tl.to(phone, { autoAlpha: 1, scale: s0, duration: 3 }, 48.5)
    tl.to(film, { autoAlpha: 0, duration: 1.5 }, 52)

    /* match */
    tl.addLabel('match', 50)
    inn('#c3', 51)
    pulse('#aH', 54)
    tl.to(
      cards[1],
      { x: 330, rotation: 18, duration: 3.5, ease: 'power2.in' },
      54.6,
    )
    tl.fromTo(
      '#toast',
      { autoAlpha: 0, y: -10 },
      { autoAlpha: 1, y: 0, duration: 1 },
      56.5,
    )
    tl.to('#toast', { autoAlpha: 0, duration: 1 }, 59)
    tl.fromTo(
      '#sMatch',
      { autoAlpha: 0, scale: 1.08 },
      { autoAlpha: 1, scale: 1, duration: 2 },
      60,
    )
    tl.fromTo(
      '#avA',
      { x: -90, rotation: -20 },
      { x: 0, rotation: 0, duration: 2, ease: 'back.out(1.6)' },
      61,
    )
    tl.fromTo(
      '#avB',
      { x: 90, rotation: 20 },
      { x: 0, rotation: 0, duration: 2, ease: 'back.out(1.6)' },
      61,
    )
    tl.fromTo(
      '#hb',
      { scale: 0 },
      { scale: 1, duration: 1.2, ease: 'back.out(2)' },
      62.6,
    )
    tl.fromTo(
      '#mT',
      { y: 20, autoAlpha: 0 },
      { y: 0, autoAlpha: 1, duration: 1.2 },
      62.8,
    )

    /* chat */
    out('#c3', 64)
    tl.addLabel('chat', 66)
    tl.to(stage, { backgroundColor: BG.chat, duration: 3 }, 64)
    inn('#c4', 66)
    tl.fromTo(
      '#sChat',
      { autoAlpha: 1, xPercent: 100 },
      { xPercent: 0, duration: 2, ease: 'power2.out' },
      66.5,
    )
    tl.set('#typing', { autoAlpha: 0 }, 0)
    let t = 69
    CHAT.forEach((m, i) => {
      if (!m.me) {
        tl.to('#typing', { autoAlpha: 1, duration: 0.3 }, t)
        tl.to('#typing', { autoAlpha: 0, duration: 0.3 }, t + 1)
        t += 1.1
      }
      tl.fromTo(
        bubs[i],
        { autoAlpha: 0, y: 14, scale: 0.95 },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.8, ease: 'back.out(1.6)' },
        t,
      )
      t += 1.6
    })
    out('#c4', 80.5)

    /* plan */
    tl.addLabel('plan', 82)
    tl.to(stage, { backgroundColor: BG.book, duration: 3 }, 80)
    inn('#c5', 82)
    tl.set('#sBook', { autoAlpha: 1 }, 82.5)
    tl.fromTo(
      '#sBook .dim',
      { autoAlpha: 0 },
      { autoAlpha: 1, duration: 1.5 },
      82.5,
    )
    tl.fromTo(
      '#sheet',
      { yPercent: 100 },
      { yPercent: 0, duration: 2.5, ease: 'power3.out' },
      82.5,
    )
    tl.to('#o1 .ring2', { opacity: 1, duration: 1 }, 85.5)
    tl.to('#o1 .rad i', { scale: 1, duration: 0.8, ease: 'back.out(2)' }, 85.6)
    tl.to('#help', { opacity: 1, duration: 1 }, 86.2)
    const g = { n: 2 }
    const naira = (v: number) => '₦' + Math.round(v).toLocaleString('en-NG')
    const gN = $('gN'),
      pS = $('pS'),
      pF = $('pF'),
      pT = $('pT')
    tl.to(
      g,
      {
        n: 6,
        duration: 3,
        ease: 'none',
        onUpdate: () => {
          const n = Math.round(g.n)
          const sub = n * 6500
          gN.textContent = String(n)
          pS.textContent = naira(sub)
          pF.textContent = naira(sub * 0.05)
          pT.textContent = naira(sub * 1.05)
        },
      },
      87.5,
    )
    tl.fromTo(
      '#sheet .pr',
      { autoAlpha: 0, x: 10 },
      { autoAlpha: 1, x: 0, stagger: 0.5, duration: 1 },
      88,
    )
    pulse('#send', 91.5, 1.06)

    /* join: profiles gather into a heart */
    out('#c5', 93.5)
    tl.addLabel('join', 95)
    tl.to('#rings .orbit', { autoAlpha: 0, duration: 2 }, 93)
    tl.to(stage, { backgroundColor: BG.finale, duration: 3 }, 94)
    tl.to(
      phone,
      {
        x: 0,
        y: () => H() * (desk ? -0.16 : -0.2),
        scale: () => s0() * 0.18,
        autoAlpha: 0,
        duration: 3.5,
        ease: 'power2.in',
      },
      94.5,
    )
    const u = () => Math.min(W(), H()) * (desk ? 0.0135 : 0.0125)
    dots.forEach((d, i) => {
      const a = (i / HEART_DOTS) * Math.PI * 2
      const hx = 16 * Math.sin(a) ** 3
      const hy =
        -(
          13 * Math.cos(a) -
          5 * Math.cos(2 * a) -
          2 * Math.cos(3 * a) -
          Math.cos(4 * a)
        ) - 2.5
      const ang = i * 2.399
      const far = () => Math.max(W(), H()) * 0.75
      tl.fromTo(
        d,
        {
          x: () => Math.cos(ang) * far(),
          y: () => Math.sin(ang) * far(),
          rotation: ang * 40,
          autoAlpha: 0,
          scale: 0.4,
        },
        {
          x: () => hx * u(),
          y: () => hy * u(),
          rotation: 0,
          autoAlpha: 1,
          scale: 1,
          duration: 5,
          ease: 'power3.out',
        },
        96 + (i % 14) * 0.3,
      )
    })
    tl.fromTo(
      '#mk',
      { autoAlpha: 0, scale: 0.3, width: () => u() * 13 },
      { autoAlpha: 1, scale: 1, duration: 2, ease: 'back.out(1.7)' },
      101.5,
    )
    tl.to('.skip', { autoAlpha: 0, duration: 1.5 }, 99)
    inn('#fin', 102.5)
    tl.to({}, { duration: 7 }, 104)

    /* chapter rail: jump to a scene, highlight the current one */
    const buttons = Array.from(
      railEl.querySelectorAll<HTMLButtonElement>('button'),
    )
    function rail() {
      const now = tl.time()
      let on = 0
      CHAPTERS.forEach(([l], i) => {
        if (now >= tl.labels[l] - 0.5) on = i
      })
      buttons.forEach((b, i) => b.classList.toggle('on', i === on))
    }
    if (railClick) railEl.removeEventListener('click', railClick)
    railClick = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest('button')
      if (!b || !tl.scrollTrigger) return
      const st = tl.scrollTrigger
      const lt = tl.labels[b.dataset.l!] + (b.dataset.l === 'hero' ? 0 : 3)
      window.scrollTo({
        top: st.start + ((st.end - st.start) * lt) / tl.duration(),
        behavior: 'smooth',
      })
    }
    railEl.addEventListener('click', railClick)
    rail()
  }

  function sectionMotion(desk: boolean) {
    const q = (s: string) => gsap.utils.toArray<HTMLElement>(s, root)
    const reveal = (targets: string, trigger: string, stagger = 0.12) =>
      gsap.fromTo(
        q(targets),
        { autoAlpha: 0, y: 46 },
        {
          autoAlpha: 1,
          y: 0,
          duration: 0.9,
          stagger,
          ease: 'power2.out',
          scrollTrigger: {
            trigger,
            start: 'top 78%',
            toggleActions: 'play none none reverse',
          },
        },
      )
    const drift = (
      target: HTMLElement | null,
      trigger: Element,
      from: gsap.TweenVars,
      to: gsap.TweenVars,
    ) => {
      if (!target) return
      gsap.fromTo(target, from, {
        ...to,
        ease: 'none',
        scrollTrigger: {
          trigger,
          start: 'top bottom',
          end: 'bottom top',
          scrub: true,
        },
      })
    }

    /* people: portraits rise in, their dishes float out of the frame */
    reveal('.pp', '.pp-row')
    q('.pp').forEach((p, i) => {
      drift(
        p.querySelector('.pp-photo img'),
        p,
        { yPercent: -5 },
        { yPercent: 5 },
      )
      drift(
        p.querySelector('.pp-dish'),
        p,
        { y: desk ? 70 + i * 10 : 40, rotation: -30 },
        { y: desk ? -70 : -30, rotation: 30 },
      )
    })

    /* food lovers: the plates turn as the steps arrive */
    reveal('.lv', '.lv-steps', 0.14)
    q('.lv-plate').forEach((p) =>
      drift(p, p, { rotation: -26 }, { rotation: 26 }),
    )

    /* home cooks: the cook-side phone turns in 3D as each step arrives (pinned) */
    const s = () =>
      desk ? Math.min(1, (H() - 150) / 620) : Math.min(0.6, (H() - 330) / 620)
    const py = () => (desk ? 24 : 300 + 310 * s() - H() / 2)
    const px = () => (desk ? W() * 0.16 : 0)
    const steps = q('.er-step')
    const scr = q('.cs')
    const etl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: '.er-pin',
        start: 'top top',
        end: 'bottom bottom',
        scrub: 0.8,
        invalidateOnRefresh: true,
      },
    })
    etl.fromTo(
      '#cphone',
      {
        x: px,
        y: () => py() + 90,
        scale: s,
        rotationY: desk ? -30 : 0,
        rotationX: 12,
        rotationZ: desk ? 7 : -3,
      },
      {
        y: py,
        rotationY: desk ? -14 : 0,
        rotationX: 3,
        rotationZ: 0,
        duration: 2,
        ease: 'power2.out',
      },
      0,
    )
    for (let i = 1; i < steps.length; i++) {
      const t = i * 2.3
      etl.to(steps[i - 1], { autoAlpha: 0, y: -30, duration: 0.7 }, t - 0.4)
      etl.fromTo(
        steps[i],
        { autoAlpha: 0, y: 30 },
        { autoAlpha: 1, y: 0, duration: 0.8 },
        t + 0.3,
      )
      etl.to(
        '#cphone',
        {
          rotationY: desk ? (i % 2 ? 14 : -14) : 0,
          rotationZ: desk ? (i % 2 ? -2 : 2) : 0,
          duration: 1.2,
          ease: 'power2.inOut',
        },
        t - 0.3,
      )
      etl.to(
        scr[i - 1],
        { autoAlpha: 0, xPercent: -18, duration: 0.4 },
        t - 0.1,
      )
      etl.fromTo(
        scr[i],
        { autoAlpha: 0, xPercent: 18 },
        { autoAlpha: 1, xPercent: 0, duration: 0.5 },
        t + 0.3,
      )
    }
    etl.to('.cs-req .acc', { scale: 1.08, duration: 0.5 }, 3 * 2.3 + 0.9)
    etl.to('.cs-req .acc', { scale: 1, duration: 0.5 }, 3 * 2.3 + 1.4)
    if (desk) {
      etl.fromTo(
        '.er-photo',
        { y: 90, rotation: -11 },
        { y: -90, rotation: -4, duration: 11.5 },
        0,
      )
      etl.fromTo(
        '.er-dish.d1',
        { y: -40, rotation: -20 },
        { y: 120, rotation: 50, duration: 11.5 },
        0,
      )
      etl.fromTo(
        '.er-dish.d2',
        { y: 140, rotation: 10 },
        { y: -140, rotation: -40, duration: 11.5 },
        0,
      )
      etl.fromTo(
        '.er-dish.d3',
        { y: 60, rotation: 0 },
        { y: -180, rotation: 30, duration: 11.5 },
        0,
      )
    }
    etl.to({}, { duration: 1 }, 10.5)

    /* chefs: the two photographs drift at different depths */
    const cf = root.querySelector('.cf-media')
    if (cf) {
      drift(
        root.querySelector('.cf-a img'),
        cf,
        { yPercent: -6 },
        { yPercent: 6 },
      )
      drift(
        root.querySelector('.cf-b'),
        cf,
        { y: desk ? 60 : 24 },
        { y: desk ? -60 : -24 },
      )
    }

    /* trust: cards rise in */
    reveal('.tr', '.tr-grid', 0.08)

    /* why: the communal table slowly comes into focus */
    const why = root.querySelector('.why')
    if (why)
      drift(
        root.querySelector('.why-photo img'),
        why,
        { scale: 1.16 },
        { scale: 1 },
      )
  }

  const onLoad = () => ScrollTrigger.refresh()
  window.addEventListener('load', onLoad)

  return () => {
    window.removeEventListener('load', onLoad)
    ScrollTrigger.removeEventListener('refreshInit', sizeTbl)
    if (railClick) railEl.removeEventListener('click', railClick)
    ctx.revert()
  }
}
