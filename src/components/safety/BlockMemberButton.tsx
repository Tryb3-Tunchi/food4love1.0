'use client'

import { Ban } from 'lucide-react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { SAFETY_REFRESH_KEYS, blockMember } from './memberSafety'

// Block a member from their profile. Sits beside the Report button and uses the same look.
// Enforced by the server (discovery, likes, matching and messaging); the other member is not told.
export function BlockMemberButton({
  targetId,
  name,
  className = '',
  after = '/swipe',
}: {
  targetId: string
  name?: string | null
  className?: string
  after?: string
}) {
  const [busy, setBusy] = useState(false)
  const router = useRouter()
  const queryClient = useQueryClient()

  async function onBlock() {
    const who = name?.trim() || 'this member'
    if (
      !window.confirm(
        `Block ${who}? You will no longer see each other, and any chat between you will end. They will not be told. Bookings are not affected.`,
      )
    )
      return
    setBusy(true)
    const error = await blockMember(targetId)
    setBusy(false)
    if (error) {
      toast.error(error, { id: 'safety-action' })
      return
    }
    toast.success(`${who} is blocked`, { id: 'safety-action' })
    for (const key of SAFETY_REFRESH_KEYS)
      void queryClient.invalidateQueries({ queryKey: [...key] })
    router.push(after)
  }

  return (
    <button
      type="button"
      onClick={() => void onBlock()}
      disabled={busy}
      aria-label="Block this member"
      title="Block this member"
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--text-3)] transition hover:border-red-500/30 hover:text-red-500 disabled:opacity-50 ${className}`}
    >
      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
      Block
    </button>
  )
}
