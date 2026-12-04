'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { unblockMember } from './memberSafety'

interface BlockedMember {
  id: string
  full_name: string
  role: string | null
  created_at: string
}

// Settings: the members you have blocked, with Unblock. Unblocking does not bring back a match
// or a conversation that the block ended.
export function BlockedMembersCard() {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const blocked = useQuery({
    queryKey: ['blocked-members'],
    queryFn: async (): Promise<BlockedMember[]> => {
      const response = await fetch('/api/blocks', { cache: 'no-store' })
      if (!response.ok) throw new Error('Could not load blocked members')
      return ((await response.json()) as { items: BlockedMember[] }).items
    },
  })

  const onUnblock = async (person: BlockedMember) => {
    if (
      !window.confirm(
        `Unblock ${person.full_name}? You may see each other in discovery again. Your previous chat stays closed.`,
      )
    )
      return
    setBusy(person.id)
    const error = await unblockMember(person.id)
    setBusy(null)
    if (error) {
      toast.error(error, { id: 'safety-action' })
      return
    }
    toast.success(`${person.full_name} is unblocked`, { id: 'safety-action' })
    void queryClient.invalidateQueries({ queryKey: ['blocked-members'] })
    void queryClient.invalidateQueries({ queryKey: ['swipe-candidates'] })
  }

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]">
      <div className="px-4 py-4">
        <p className="text-sm font-semibold text-[var(--text-1)]">
          Blocked members
        </p>
        <p className="mt-0.5 text-xs text-[var(--text-3)]">
          People you block cannot see you, like you or message you, and are not
          told.
        </p>
      </div>
      {blocked.isLoading ? (
        <p className="px-4 pb-4 text-xs text-[var(--text-3)]" role="status">
          Loading…
        </p>
      ) : blocked.isError ? (
        <p className="px-4 pb-4 text-xs text-[var(--text-3)]">
          Could not load the list.{' '}
          <button
            type="button"
            className="font-semibold text-[var(--text-1)] underline"
            onClick={() => void blocked.refetch()}
          >
            Try again
          </button>
        </p>
      ) : (blocked.data?.length ?? 0) === 0 ? (
        <p className="px-4 pb-4 text-xs text-[var(--text-3)]">
          You have not blocked anyone.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {blocked.data!.map((person) => (
            <li key={person.id} className="flex items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1 truncate text-sm text-[var(--text-1)]">
                {person.full_name}
                <span className="ml-2 text-xs text-[var(--text-3)]">
                  {person.role === 'cook' ? 'Home chef' : 'Food lover'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void onUnblock(person)}
                disabled={busy === person.id}
                className="min-h-11 rounded-lg px-3 text-sm font-semibold text-[var(--text-1)] underline decoration-[var(--accent)] decoration-2 underline-offset-4 disabled:opacity-50"
              >
                Unblock
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
