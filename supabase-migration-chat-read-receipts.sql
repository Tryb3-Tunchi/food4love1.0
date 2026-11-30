-- Chat read receipts: lets a member mark the messages THEY RECEIVED in one of THEIR active
-- conversations as read. Nothing else.
--
-- WHY (production, checked read-only on 2026-11-30):
--   * public.mark_messages_read does not exist (it was part of
--     supabase-migration-chat-notifications-fixes.sql, which was never applied);
--   * public.messages has SELECT and INSERT policies only, no UPDATE policy, so the app's
--     fallback "update messages set read_at" is filtered by RLS to 0 rows WITHOUT an error;
--   * result: read_at has never been stored (0 of 13 messages ever marked read), and every
--     refresh restores the unread badge.
--
-- WHY NOT the old chat-notifications-fixes migration: it also creates a broad
-- "Users update own notifications" policy, which would undo the column-locked notifications
-- lockdown applied on 2026-11-24. This file contains ONLY the read-receipt function.
--
-- SAFETY
--   * additive: one function; no table, policy or row is created, changed or deleted here;
--   * SECURITY DEFINER, but it can only set read_at = now(), only on messages of a conversation
--     the caller belongs to (status 'matched'), only on messages the caller did NOT send, and
--     only where read_at is still empty (a read time is never moved);
--   * callable by signed-in members only (not anon, not public);
--   * safe to re-run.
--
-- ROLLBACK:  drop function if exists public.mark_messages_read(uuid);

begin;

create or replace function public.mark_messages_read(p_match_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  updated_count integer;
begin
  if v_uid is null or p_match_id is null then
    return 0;
  end if;

  update public.messages as m
     set read_at = now()
   where m.match_id = p_match_id
     and m.read_at is null
     and m.sender_id is distinct from v_uid
     and exists (
       select 1
         from public.matches as mt
        where mt.id = m.match_id
          and mt.status = 'matched'
          and (mt.user1_id = v_uid or mt.user2_id = v_uid)
     );

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke all on function public.mark_messages_read(uuid) from public, anon;
grant execute on function public.mark_messages_read(uuid) to authenticated;

-- Self-check: abort (nothing kept) unless the function is installed exactly as intended.
do $$
declare
  fn oid := to_regprocedure('public.mark_messages_read(uuid)');
begin
  if fn is null then
    raise exception 'mark_messages_read was not created';
  end if;
  if not (select prosecdef from pg_proc where oid = fn) then
    raise exception 'mark_messages_read must be SECURITY DEFINER';
  end if;
  if has_function_privilege('anon', fn, 'execute') then
    raise exception 'anon must not be able to call mark_messages_read';
  end if;
  if not has_function_privilege('authenticated', fn, 'execute') then
    raise exception 'signed-in members must be able to call mark_messages_read';
  end if;
end;
$$;

commit;

-- READ-ONLY checks to run afterwards:
--   select proname, prosecdef from pg_proc where proname = 'mark_messages_read';
--   select count(*) filter (where read_at is not null) as ever_read from public.messages;
