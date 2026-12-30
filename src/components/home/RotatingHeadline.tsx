'use client'

import { useEffect, useState } from 'react'
import { cx } from './HomeParts'

const HOLD_MS = 5000

// The hero headline. Every line sits in the same grid cell, so the block is always as tall as
// the longest line and nothing around it moves when the text changes. Words leave and arrive
// one after another (CSS transitions keyed on .on/.out), which reads as one sentence handing
// over to the next rather than a slide being swapped.
//
// No visible player controls. The rotation holds while a mouse rests on the headline, while
// anything inside it has keyboard focus, and while the tab is hidden. Keyboard users also get a
// pause button that stays invisible until it is focused (like a skip link), so the moving text
// can still be stopped (WCAG 2.2.2). Screen readers get one stable heading (the first line).
// With reduced motion, or before the script runs, the first line is shown on its own.
export function RotatingHeadline({
  lines,
  as: Tag = 'h1',
  id,
}: {
  lines: readonly string[]
  as?: 'h1' | 'h2'
  id?: string
}) {
  const [index, setIndex] = useState(0)
  const [previous, setPrevious] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [holding, setHolding] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReady(!reduce.matches)
    update()
    reduce.addEventListener('change', update)
    const onVisibility = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      reduce.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  useEffect(() => {
    if (!ready || paused || holding || hidden) return
    const timer = window.setTimeout(() => {
      setPrevious(index)
      setIndex((index + 1) % lines.length)
    }, HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [ready, paused, holding, hidden, index, lines.length])

  return (
    <div
      className={cx('rot', ready && 'live')}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHolding(true)}
      onPointerLeave={() => setHolding(false)}
      onFocus={() => setHolding(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHolding(false)
      }}
    >
      <Tag id={id}>
        <span className="sr-only">{lines[0]}</span>
        <span className="rot-stack" aria-hidden="true">
          {lines.map((line, n) => (
            <span
              key={line}
              className={cx(
                'rl',
                n === index && 'on',
                n === previous && n !== index && 'out',
              )}
            >
              {line.split(' ').map((word, w) => (
                <span key={w}>
                  <span
                    className="rw"
                    style={{ '--i': w } as React.CSSProperties}
                  >
                    {word}
                  </span>{' '}
                </span>
              ))}
            </span>
          ))}
        </span>
      </Tag>
      {ready && (
        <button
          type="button"
          className="rot-pp"
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? 'Resume rotating headlines' : 'Pause rotating headlines'}
        </button>
      )}
    </div>
  )
}
