'use client'

import { useEffect, useState } from 'react'
import { cx } from './HomeParts'

const HOLD_MS = 5000

// The hero headline. Every line sits in the same grid cell, so the block is always as tall as
// the longest line and nothing around it moves when the text changes. Words leave and arrive
// one after another (CSS transitions keyed on .on/.out), which reads as one sentence handing
// over to the next rather than a slide being swapped.
//
// Screen readers get one stable heading (the first line). With reduced motion, or before the
// script runs, the first line is shown on its own and the controls stay hidden (see the CSS).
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

  const show = (next: number) => {
    setPrevious(index)
    setIndex(next)
  }

  useEffect(() => {
    if (!ready || paused || hidden) return
    const timer = window.setTimeout(() => {
      setPrevious(index)
      setIndex((index + 1) % lines.length)
    }, HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [ready, paused, hidden, index, lines.length])

  return (
    <div className={cx('rot', ready && 'live')}>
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
      <div className="rot-ctl">
        <button
          type="button"
          className="rot-pp"
          aria-pressed={paused}
          aria-label="Pause rotating headlines"
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? (
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5 3.5v9l7-4.5z" fill="currentColor" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5 3h2v10H5zM9 3h2v10H9z" fill="currentColor" />
            </svg>
          )}
        </button>
        {/* progress and quick jump for pointer users; keyboard users have the pause button */}
        <div className="rot-dots" aria-hidden="true">
          {lines.map((line, n) => (
            <button
              type="button"
              key={line}
              className={cx('rot-dot', n === index && 'on')}
              tabIndex={-1}
              onClick={() => n !== index && show(n)}
            >
              <i
                key={n === index ? `${index}-${paused}` : undefined}
                className={cx(n === index && !paused && !hidden && 'run')}
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
