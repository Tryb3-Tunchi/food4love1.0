'use client'

import { useEffect, useRef, useState } from 'react'
import {
  BellOff,
  BellRing,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import type { DeviceAction, DeviceView } from '@/lib/push/activationView'

// "This device" notifications panel: presentation only (state comes from deviceView). Kept free
// of hooks that touch the browser or the server, so every state can be rendered and checked.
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
  // Instructions and errors stay on screen: bring them into view above the bottom navigation.
  useEffect(() => {
    if (view.important)
      panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [view.important, view.state])
  useEffect(() => setShowSteps(false), [view.state, view.title])

  const stepsVisible = view.guide !== null && (view.guideOpen || showSteps)
  const warn = view.state === 'blocked' || view.state === 'failed'
  const spinning = view.state === 'waiting' || view.state === 'setting_up'

  return (
    <div
      ref={panelRef}
      className="scroll-mb-40 px-5 pb-4"
      aria-live="polite"
      data-state={view.state}
    >
      {view.state === 'checking' ? (
        <p className="text-xs text-[var(--text-3)]" role="status">
          {view.title}
        </p>
      ) : (
        <div
          className={
            warn
              ? 'border-[var(--warning,#d97706)]/50 space-y-3 rounded-2xl border bg-[var(--bg-2)] p-4'
              : view.state === 'enabled'
                ? 'space-y-3 rounded-2xl bg-[var(--bg-2)] p-4'
                : 'space-y-3 rounded-2xl bg-[var(--bg-2)] p-4'
          }
          role={warn ? 'alert' : 'status'}
        >
          <div className="flex items-start gap-3">
            <span
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                view.state === 'enabled'
                  ? 'bg-[var(--success)]/15'
                  : warn
                    ? 'bg-[var(--warning,#d97706)]/15'
                    : 'bg-[var(--accent-soft)]'
              }`}
            >
              {spinning ? (
                <Loader2
                  className="h-4 w-4 animate-spin text-[var(--accent)]"
                  aria-hidden="true"
                />
              ) : view.state === 'enabled' ? (
                <CheckCircle2
                  className="h-4 w-4 text-[var(--success)]"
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
            </div>
          </div>

          {view.guide && !stepsVisible && (
            <button
              type="button"
              onClick={() => {
                setShowSteps(true)
                onShowSteps?.()
              }}
              aria-expanded={false}
              className="text-sm font-semibold text-[var(--accent)] underline-offset-2 hover:underline"
            >
              How do I allow them?
            </button>
          )}
          {view.guide && stepsVisible && (
            <ol className="ml-5 list-decimal space-y-1.5 text-sm leading-5 text-[var(--text-1)]">
              {view.guide.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}

          {view.action && (
            <button
              type="button"
              onClick={() => view.action && onAction(view.action)}
              disabled={busy}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-60 sm:w-auto"
            >
              {view.action === 'recheck' ? (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              ) : (
                <BellRing className="h-4 w-4" aria-hidden="true" />
              )}
              {view.actionLabel}
            </button>
          )}

          {view.state === 'enabled' && (onSendTest || onTurnOff) && (
            <div className="flex flex-wrap items-center gap-2">
              {onSendTest && (
                <button
                  type="button"
                  onClick={onSendTest}
                  disabled={busy}
                  className="rounded-lg px-2.5 py-2 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                >
                  Send a test
                </button>
              )}
              {onTurnOff && (
                <button
                  type="button"
                  onClick={onTurnOff}
                  disabled={busy}
                  className="rounded-lg px-2.5 py-2 text-sm font-semibold text-[var(--text-2)] hover:bg-[var(--bg-3,var(--bg-2))] disabled:opacity-50"
                >
                  Turn off on this device
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
