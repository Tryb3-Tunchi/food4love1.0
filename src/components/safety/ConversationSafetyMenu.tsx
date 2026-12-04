'use client'

import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Ban, Flag, MoreVertical, UserMinus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { SAFETY_REFRESH_KEYS, blockMember, unmatch } from './memberSafety'

// The conversation's safety actions, in one small menu in the chat header:
//   Unmatch  ends this match for both (messages kept for moderation; bookings untouched)
//   Block    ends it AND stops all future contact in either direction
//   Report   sends the profile to Food4Love Support (unchanged existing flow)
export function ConversationSafetyMenu({
  matchId,
  otherId,
  otherName,
  onReport,
}: {
  matchId: string
  otherId: string
  otherName: string
  onReport: () => void
}) {
  const router = useRouter()
  const queryClient = useQueryClient()

  const done = (message: string) => {
    toast.success(message, { id: 'safety-action' })
    for (const key of SAFETY_REFRESH_KEYS)
      void queryClient.invalidateQueries({ queryKey: [...key] })
    router.push('/chat')
  }

  const onUnmatch = async () => {
    if (
      !window.confirm(
        `Unmatch ${otherName}? This conversation ends for both of you. Bookings are not affected.`,
      )
    )
      return
    const error = await unmatch(matchId)
    if (error) toast.error(error, { id: 'safety-action' })
    else done(`You unmatched ${otherName}`)
  }

  const onBlock = async () => {
    if (
      !window.confirm(
        `Block ${otherName}? This conversation ends and you will no longer see each other. They will not be told. Bookings are not affected.`,
      )
    )
      return
    const error = await blockMember(otherId)
    if (error) toast.error(error, { id: 'safety-action' })
    else done(`${otherName} is blocked`)
  }

  const item =
    'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-sm outline-none data-[highlighted]:bg-[var(--bg-2)]'

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label="Conversation options"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <MoreVertical className="h-5 w-5 text-[var(--text-1)]" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-[200px] rounded-xl border border-[var(--border)] bg-[var(--card,var(--bg))] p-1.5 text-[var(--text-1)] shadow-lg"
        >
          <DropdownMenu.Item className={item} onSelect={() => void onUnmatch()}>
            <UserMinus className="h-4 w-4" aria-hidden="true" /> Unmatch
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={`${item} text-red-600`}
            onSelect={() => void onBlock()}
          >
            <Ban className="h-4 w-4" aria-hidden="true" /> Block
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={onReport}>
            <Flag className="h-4 w-4" aria-hidden="true" /> Report
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
