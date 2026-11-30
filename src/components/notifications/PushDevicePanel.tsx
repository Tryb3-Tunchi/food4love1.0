'use client'

import { useEffect, useId, useRef, useState } from 'react'
import {
  BellOff,
  BellRing,
  ChevronDown,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import type { DeviceAction, DeviceView } from '@/lib/push/activationView'

// Space kept clear at the bottom of the screen: bottom navigation (~76 px) + the floating Chef Chi
// button (bottom-24 + 56 px) + breathing room. Matches the panel's scroll-mb-40 (160 px).
const CLEAR_BOTTOM = 160

// Scroll only if the panel is partly hidden above the top or behind the bottom area.
function keepVisible(el: HTMLElement | null) {
  if (!el || typeof window === 'undefined') return
  const rect = el.getBoundingClientRect()
  if (rect.top < 0 || rect.bottom > window.innerHeight - CLEAR_BOTTOM)
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

// "This device" notifications panel: presentation only (state comes from deviceView). Kept free
// of hooks that touch the browser or the server, so every state can be rendered and checked.
//
// Progressive disclosure: a short explanation, ONE primary button, and the detailed steps behind
// a help link that opens and closes again. Successful activation is a single compact row.
export function PushDevicePanel({
  view,
  busy,
  onAction,
  onSendTest,
  onTurnOff,
  onShowSteps,
}: {
  view: DeviceView
  busy: boolean
  onAction: (action: DeviceAction) => void
  onSendTest?: () => void
  onTurnOff?: () => void
  onShowSteps?: () => void // opening the steps counts as asking for notifications here
}) {
  const [showSteps, setShowSteps] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const stepsId = useId()

  // Instructions and errors stay visible above the bottom navigation and Chef Chi, but the page
  // only moves when the panel is actually hidden (no jumps while the person is looking at it).
  useEffect(() => {
    if (view.important) keepVisible(panelRef.current)
  }, [view.important, view.state])
  // a different situation: outdated instructions disappear at once
  useEffect(() => setShowSteps(false), [view.state, view.title])

  if (view.state === 'checking')
    return (
      <div ref={panelRef} className="px-5 pb-4" data-state={view.state}>
        <p className="text-xs text-[var(--text-3)]" role="status">
          {view.title}
        </p>
      </div>
    )

  // Enabled: compact and reassuring, no troubleshooting panel.
  if (view.state === 'enabled')
    return (
      <div
        ref={panelRef}
        className="px-5 pb-4"
        aria-live="polite"
        data-state={view.state}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p
            className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]"
            role="status"
          >
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--success)]"
              aria-hidden="true"
            />
            {view.title}
          </p>
          {(onSendTest || onTurnOff) && (
            <p className="flex items-center text-sm">
              {onSendTest && (
                <button
                  type="button"
                  onClick={onSendTest}
                  disabled={busy}
                  className="min-h-11 rounded-lg px-2 font-semibold text-[var(--text-1)] underline decoration-[var(--accent)] decoration-2 underline-offset-4 hover:bg-[var(--accent-soft)] disabled:opacity-50"
                >
                  Send a test
                </button>
              )}
              {onSendTest && onTurnOff && (
                <span className="text-[var(--text-3)]" aria-hidden="true">
                  |
                </span>
              )}
              {onTurnOff && (
                <button
                  type="button"
                  onClick={onTurnOff}
                  disabled={busy}
                  className="min-h-11 rounded-lg px-2 font-semibold text-[var(--text-2)] hover:bg-[var(--bg-2)] disabled:opacity-50"
                >
                  Turn off
                </button>
              )}
            </p>
          )}
        </div>
        {view.body && (
          <p className="ml-[18px] text-xs text-[var(--text-3)]">{view.body}</p>
        )}
      </div>
    )

  const warn = view.state === 'blocked' || view.state === 'failed'
  const spinning = view.state === 'waiting' || view.state === 'setting_up'
  return (
    <div
      ref={panelRef}
      className="scroll-mb-40 px-5 pb-4"
      aria-live="polite"
      data-state={view.state}
    >
      <div
        className={`space-y-3 rounded-2xl bg-[var(--bg-2)] p-4 ${
          warn ? 'border border-[var(--border)]' : ''
        }`}
        role={warn ? 'alert' : 'status'}
      >
        <div className="flex items-start gap-3">
          <span
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
              warn ? 'bg-[var(--accent-soft)]' : 'bg-[var(--accent-soft)]'
            }`}
          >
            {spinning ? (
              <Loader2
                className="h-4 w-4 animate-spin text-[var(--accent)]"
                aria-hidden="true"
              />
            ) : warn ? (
              <BellOff
                className="h-4 w-4 text-[var(--warning,#d97706)]"
                aria-hidden="true"
              />
            ) : (
              <BellRing
                className="h-4 w-4 text-[var(--accent)]"
                aria-hidden="true"
              />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text-1)]">
              {view.title}
            </p>
            {view.body && (
              <p className="mt-0.5 text-sm leading-5 text-[var(--text-2)]">
                {view.body}
              </p>
            )}
            {view.link && (
              <button
                type="button"
                onClick={() => view.link && onAction(view.link.action)}
                className="mt-1 min-h-11 text-sm font-semibold text-[var(--text-1)] underline decoration-[var(--accent)] decoration-2 underline-offset-4"
              >
                {view.link.label}
              </button>
            )}
          </div>
        </div>

        {view.guide && (
          <div>
            <button
              type="button"
              onClick={() => {
                const next = !showSteps
                setShowSteps(next)
                if (next) {
                  onShowSteps?.()
                  // the opened steps (and the button under them) stay above the bottom navigation
                  requestAnimationFrame(() => keepVisible(panelRef.current))
                }
              }}
              aria-expanded={showSteps}
              aria-controls={stepsId}
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--text-1)] underline decoration-[var(--accent)] decoration-2 underline-offset-4"
            >
              {showSteps ? 'Hide steps' : view.guideLabel}
              <ChevronDown
                className={`h-4 w-4 transition-transform ${showSteps ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {showSteps && (
              <ol
                id={stepsId}
                className="ml-5 mt-1 list-decimal space-y-1.5 text-sm leading-5 text-[var(--text-1)]"
              >
                {view.guide.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
          </div>
        )}

        {view.action && (
          <button
            type="button"
            onClick={() => view.action && onAction(view.action)}
            disabled={busy}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-strong)] px-4 text-sm font-bold text-white disabled:opacity-60 dark:bg-[var(--accent)] dark:text-[#231815] sm:w-auto"
          >
            {view.action === 'recheck' ? (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            ) : (
              <BellRing className="h-4 w-4" aria-hidden="true" />
            )}
            {view.actionLabel}
          </button>
        )}
      </div>
    </div>
  )
}
