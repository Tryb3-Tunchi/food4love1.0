import { createClient } from '@/lib/supabase/client'
import { Message } from '@/types/db'

const sb = () => createClient()

export async function getMessages(matchId: string): Promise<Message[]> {
  const { data } = await sb()
    .from('messages')
    .select('*')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true })
  return data ?? []
}

export async function sendMessage(
  matchId: string,
  senderId: string,
  content: string,
): Promise<Message> {
  const { data, error } = await sb()
    .from('messages')
    .insert({ match_id: matchId, sender_id: senderId, content })
    .select()
    .single()
  if (error) throw error
  return data
}

// Marks the other person's messages in ONE conversation as read, and says truthfully whether
// anything was stored, so the caller never shows a "Read" state (or drops the badge) that the
// database did not keep.
//
// Uses the `mark_messages_read` database function (supabase-migration-chat-read-receipts.sql):
// it can only set read_at on messages the caller received, in their own active conversation.
// If that function is not installed, a direct update is tried and its rows are COUNTED: with no
// UPDATE policy on messages (production on 2026-11-30), RLS filters it to 0 rows without an
// error, and that used to be reported as success, which is why the badge came back on refresh.
export async function markConversationRead(
  matchId: string,
  userId: string,
): Promise<boolean> {
  const supabase = sb()
  const { data, error } = await supabase.rpc('mark_messages_read', {
    p_match_id: matchId,
  })
  if (!error) return typeof data === 'number' && data > 0

  const { data: updated, error: updateError } = await supabase
    .from('messages')
    .update({ read_at: new Date().toISOString() })
    .eq('match_id', matchId)
    .neq('sender_id', userId)
    .is('read_at', null)
    .select('id')
  return !updateError && (updated?.length ?? 0) > 0
}

// The ONE counting rule for unread chat messages, shared by the navigation badge and the inbox:
// messages from the other person, not yet read, in conversations this member BELONGS TO that are
// still active (status 'matched'). Scoping by the member's own matches matters: the messages
// SELECT policy also lets admins with messages:manage read every conversation, and those must
// never count as this member's unread messages.
export async function countUnreadMessages(userId: string): Promise<number> {
  const supabase = sb()
  const { data: matches, error } = await supabase
    .from('matches')
    .select('id')
    .or(`user1_id.eq.${userId},user2_id.eq.${userId}`)
    .eq('status', 'matched')
  if (error) throw error
  const ids = (matches ?? []).map((m) => m.id as string)
  if (ids.length === 0) return 0
  const { count, error: countError } = await supabase
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .in('match_id', ids)
    .neq('sender_id', userId)
    .is('read_at', null)
  if (countError) throw countError
  return count ?? 0
}
