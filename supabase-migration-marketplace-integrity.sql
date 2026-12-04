-- Marketplace integrity: one server-side matching rule, atomic likes and matches, member blocking
-- and unmatching, and no direct member writes to swipes or matches.
--
-- PREPARED, NOT APPLIED. Validate in the PGlite sandbox and on staging first.
-- Production evidence that motivated it (read-only, 3 Dec 2026):
--   * authenticated holds INSERT/UPDATE/DELETE on public.swipes under policy "Own swipes"
--     (FOR ALL, auth.uid() = swiper_id): any member could write likes directly, skipping every
--     check in /api/swipes (role, onboarding, suspension, adult confirmation), and the
--     notify_on_like trigger would alert the target with the sender's name;
--   * authenticated also holds INSERT/UPDATE/DELETE on public.matches (only RLS stops it today);
--   * the like -> mutual check -> match sequence ran as 4-6 separate API requests;
--   * 5 of the 6 cooks in discovery could not be matched (demo or not adult-confirmed);
--   * matches.status had no "unmatched" state and members had no way to block each other.
--
-- WHAT IT DOES (additive except where noted)
--   1. swipes / matches: members may READ their own rows only; all writes go through the server
--      (service role). Removes the "Own swipes" FOR ALL policy (replaced by a SELECT policy).
--   2. member_blocks table: a member's own blocks, readable by that member only, written by the
--      server only.
--   3. matches: adds status 'unmatched' and ended_at / ended_by / end_reason. Existing rows are not
--      changed.
--   4. food4love_matchable_ids_for(actor, ids): THE matching rule (both onboarded, not suspended,
--      adult-confirmed, not demo, opposite roles, not blocked either way). Server only.
--      food4love_matchable_ids(ids): the same rule for the signed-in member (discovery), returns ids
--      only (never why), at most 100 per call.
--   5. food4love_record_swipe(actor, target, action): eligibility, swipe, mutual check and match in
--      ONE transaction under a per-pair lock. Never reopens an 'unmatched' or 'blocked' pair.
--      Marks the actor's like alerts from that person read once they have answered.
--   6. food4love_end_match / food4love_block_member / food4love_unblock_member: server only.
--   7. notify_on_like: no alerts for demo accounts (nobody reads them).
--   8. Database-level enforcement (triggers, independent of the deployed app version): no new
--      like, no active match and no chat message between two members while a block exists, and
--      no message into an ended match. Likes, blocks, admin re-matches and messages all serialise
--      on the same per-pair lock (or the match row lock), so concurrent requests cannot slip past.
--
-- WHAT IT DOES NOT DO
--   * It does not delete, confirm, or modify any profile, swipe, match, message or notification.
--   * It does not change message policies (members already need status = 'matched'); the trigger in
--     section 8 adds the same rule for server-side writers, plus the block check.
--   * It does not touch bookings or payments.
--
-- DEPLOY ORDER: apply this migration, verify (queries at the end), then deploy the application.
-- The application also works before it is applied (it falls back to its previous checks).
-- ROLLBACK: see the end of this file.

begin;

-- ============================================================== 1. no direct member writes
-- swipes: members read their own swipes (the discovery feed skips people already swiped).
revoke insert, update, delete, truncate, references, trigger on public.swipes from anon, authenticated;
revoke all on public.swipes from anon;
grant select on public.swipes to authenticated;
drop policy if exists "Own swipes" on public.swipes;
drop policy if exists "Members read own swipes" on public.swipes;
create policy "Members read own swipes" on public.swipes
  for select to authenticated using (auth.uid() = swiper_id);

-- matches: participants read their matches (policy unchanged); nobody but the server writes.
revoke insert, update, delete, truncate, references, trigger on public.matches from anon, authenticated;
revoke all on public.matches from anon;
grant select on public.matches to authenticated;

-- PostgreSQL 17 MAINTAIN (VACUUM/ANALYZE/REINDEX/CLUSTER/REFRESH/LOCK) is not needed by members.
do $$
begin
  execute 'revoke maintain on public.swipes, public.matches from anon, authenticated';
exception when syntax_error or undefined_object then
  null; -- older PostgreSQL: the privilege does not exist
end $$;

-- ============================================================== 2. member blocks
create table if not exists public.member_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists member_blocks_blocked_idx on public.member_blocks (blocked_id);
alter table public.member_blocks enable row level security;
revoke all on public.member_blocks from anon, authenticated;
grant select on public.member_blocks to authenticated;
drop policy if exists "Members read own blocks" on public.member_blocks;
create policy "Members read own blocks" on public.member_blocks
  for select to authenticated using (auth.uid() = blocker_id);

-- ============================================================== 3. match lifecycle
alter table public.matches add column if not exists ended_at timestamptz;
alter table public.matches add column if not exists ended_by uuid references public.profiles (id) on delete set null;
alter table public.matches add column if not exists end_reason text;
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.matches'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.matches drop constraint %I', c);
  end loop;
end $$;
alter table public.matches add constraint matches_status_check
  check (status = any (array['pending', 'matched', 'expired', 'blocked', 'unmatched']));
alter table public.matches drop constraint if exists matches_end_reason_check;
alter table public.matches add constraint matches_end_reason_check
  check (end_reason is null or end_reason = any (array['unmatched', 'member_block', 'moderation']));

-- Shared helpers (server only). The pair lock is a transaction-scoped advisory lock keyed on the
-- ordered pair; it is re-entrant, so a function holding it may fire the triggers below safely.
create or replace function public.food4love_lock_pair(p_one uuid, p_two uuid)
returns void
language sql
volatile
set search_path = public, pg_temp
as $$
  select pg_advisory_xact_lock(hashtextextended(
    least(p_one, p_two)::text || ':' || greatest(p_one, p_two)::text, 0));
$$;

create or replace function public.food4love_blocked_between(p_one uuid, p_two uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.member_blocks b
     where (b.blocker_id = p_one and b.blocked_id = p_two)
        or (b.blocker_id = p_two and b.blocked_id = p_one));
$$;

-- ============================================================== 4. the matching rule
create or replace function public.food4love_matchable_ids_for(p_actor uuid, p_ids uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select t.id
    from public.profiles a
    join public.profiles t on t.id = any (p_ids)
   where a.id = p_actor
     and t.id <> a.id
     and a.role in ('cook', 'buyer') and t.role in ('cook', 'buyer') and t.role <> a.role
     and a.onboarding_complete is true and t.onboarding_complete is true
     and coalesce(a.suspended, false) = false and coalesce(t.suspended, false) = false
     and a.age_confirmed_at is not null and t.age_confirmed_at is not null
     and not coalesce(a.is_demo, false) and not coalesce(t.is_demo, false)
     and not exists (
       select 1 from public.member_blocks b
        where (b.blocker_id = a.id and b.blocked_id = t.id)
           or (b.blocker_id = t.id and b.blocked_id = a.id))
$$;

-- For the signed-in member's discovery feed: which of these profiles can I like? Ids only,
-- never the reason, so nothing private (adult confirmation, blocks) is revealed.
create or replace function public.food4love_matchable_ids(p_ids uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.id
    from public.food4love_matchable_ids_for(auth.uid(), (p_ids)[1:100]) as m(id)
   where auth.uid() is not null
$$;

-- ============================================================== 5. one atomic swipe
create or replace function public.food4love_record_swipe(p_actor uuid, p_target uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_a uuid := least(p_actor, p_target);
  v_b uuid := greatest(p_actor, p_target);
  v_reverse text;
  v_id uuid;
  v_status text;
begin
  if p_actor is null or p_target is null or p_actor = p_target
     or p_action not in ('like', 'pass', 'superlike') then
    return jsonb_build_object('status', 'invalid');
  end if;

  -- One decision per pair at a time (two people liking each other at the same moment, or a like
  -- racing a block). Taken BEFORE the checks, so a block committed meanwhile is always seen.
  perform public.food4love_lock_pair(p_actor, p_target);

  if public.food4love_blocked_between(p_actor, p_target) then
    return jsonb_build_object('status', 'blocked');
  end if;
  if not exists (select 1 from public.food4love_matchable_ids_for(p_actor, array[p_target])) then
    return jsonb_build_object('status', 'unavailable');
  end if;

  insert into public.swipes (swiper_id, swiped_id, action)
  values (p_actor, p_target, p_action)
  on conflict (swiper_id, swiped_id) do update set action = excluded.action;

  -- The actor has answered this person: their earlier like alert is no longer actionable.
  update public.notifications
     set read = true
   where user_id = p_actor and type = 'like' and read is not true
     and data ->> 'swiper_id' = p_target::text;

  if p_action = 'pass' then
    return jsonb_build_object('status', 'ok', 'match', false);
  end if;

  select s.action into v_reverse
    from public.swipes s where s.swiper_id = p_target and s.swiped_id = p_actor;
  if v_reverse is null or v_reverse not in ('like', 'superlike') then
    return jsonb_build_object('status', 'ok', 'match', false);
  end if;

  select m.id, m.status into v_id, v_status
    from public.matches m
   where (m.user1_id = v_a and m.user2_id = v_b) or (m.user1_id = v_b and m.user2_id = v_a)
   order by m.created_at asc
   limit 1;

  if v_id is not null then
    if v_status = 'matched' then
      return jsonb_build_object('status', 'ok', 'match', true, 'match_id', v_id, 'created', false);
    end if;
    -- A block (by a member or a moderator) or an unmatch is deliberate: never undone by likes.
    if v_status in ('blocked', 'unmatched') then
      return jsonb_build_object('status', 'ok', 'match', false);
    end if;
    -- 'expired' / 'pending': unchanged previous behaviour, both people have liked again.
    update public.matches
       set status = 'matched', expires_at = now() + interval '24 hours',
           ended_at = null, ended_by = null, end_reason = null
     where id = v_id;
    return jsonb_build_object('status', 'ok', 'match', true, 'match_id', v_id, 'created', false);
  end if;

  -- expires_at is a legacy NOT NULL column; it is no longer enforced or shown.
  insert into public.matches (user1_id, user2_id, status, expires_at)
  values (v_a, v_b, 'matched', now() + interval '24 hours')
  returning id into v_id;
  return jsonb_build_object('status', 'ok', 'match', true, 'match_id', v_id, 'created', true);
end;
$$;

-- ============================================================== 6. unmatch and block
create or replace function public.food4love_end_match(p_actor uuid, p_match uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.matches
     set status = 'unmatched', ended_at = now(), ended_by = p_actor, end_reason = 'unmatched'
   where id = p_match and status = 'matched' and p_actor in (user1_id, user2_id);
  return found;
end;
$$;

create or replace function public.food4love_block_member(p_blocker uuid, p_blocked uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_ended integer;
begin
  if p_blocker is null or p_blocked is null or p_blocker = p_blocked
     or not exists (select 1 from public.profiles where id = p_blocked) then
    return jsonb_build_object('status', 'invalid');
  end if;
  -- same per-pair lock as likes, admin re-matches and the match rule below: no race can
  -- create or reopen a match between these two while the block is being recorded
  perform public.food4love_lock_pair(p_blocker, p_blocked);
  insert into public.member_blocks (blocker_id, blocked_id)
  values (p_blocker, p_blocked) on conflict do nothing;
  -- an active conversation ends (messages are kept for moderation; nobody can send more)
  update public.matches
     set status = 'blocked', ended_at = now(), ended_by = p_blocker, end_reason = 'member_block'
   where status in ('matched', 'pending')
     and ((user1_id = p_blocker and user2_id = p_blocked) or (user1_id = p_blocked and user2_id = p_blocker));
  get diagnostics v_ended = row_count;
  -- the blocker's unread alerts from that person stop asking for attention
  update public.notifications
     set read = true
   where user_id = p_blocker and read is not true
     and (data ->> 'swiper_id' = p_blocked::text or data ->> 'other_user_id' = p_blocked::text);
  return jsonb_build_object('status', 'ok', 'ended_matches', v_ended);
end;
$$;

-- Unblocking only removes the block. An ended match stays ended (no automatic reactivation).
create or replace function public.food4love_unblock_member(p_blocker uuid, p_blocked uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.member_blocks where blocker_id = p_blocker and blocked_id = p_blocked;
  return found;
end;
$$;

revoke all on function public.food4love_matchable_ids_for(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.food4love_record_swipe(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.food4love_end_match(uuid, uuid) from public, anon, authenticated;
revoke all on function public.food4love_block_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.food4love_unblock_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.food4love_matchable_ids_for(uuid, uuid[]) to service_role;
grant execute on function public.food4love_record_swipe(uuid, uuid, text) to service_role;
grant execute on function public.food4love_end_match(uuid, uuid) to service_role;
grant execute on function public.food4love_block_member(uuid, uuid) to service_role;
grant execute on function public.food4love_unblock_member(uuid, uuid) to service_role;
revoke all on function public.food4love_matchable_ids(uuid[]) from public, anon;
grant execute on function public.food4love_matchable_ids(uuid[]) to authenticated, service_role;

-- ============================================================== 7. like alerts
create or replace function public.notify_on_like()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  swiper_name text;
begin
  if new.action not in ('like', 'superlike') then
    return new;
  end if;

  -- Do not create a second alert when a client repeats the same like.
  if tg_op = 'UPDATE'
    and old.action in ('like', 'superlike') then
    return new;
  end if;

  -- Demo accounts cannot sign in: an alert to them is never read.
  if exists (select 1 from public.profiles where id = new.swiped_id and coalesce(is_demo, false)) then
    return new;
  end if;

  select p.full_name
    into swiper_name
    from public.profiles as p
    where p.id = new.swiper_id;

  insert into public.notifications (user_id, type, title, body, data)
  values (
    new.swiped_id,
    'like',
    'Someone liked you!',
    coalesce(swiper_name, 'Someone') || ' liked your profile',
    jsonb_build_object('swiper_id', new.swiper_id, 'action', new.action)
  );

  return new;
end;
$$;

-- ============================================================== 8. database-level enforcement
-- These rules hold whatever application version is deployed (including a rolled-back one) and
-- for every writer, the service role included: triggers run for all roles, unlike RLS.
--   * no new like / superlike between two members while either has blocked the other
--     (so also no like alert);
--   * no match becomes active (insert, or reopen to 'matched') while a block exists;
--   * a chat message can only be added to an active match with no block between the two.
-- Each check takes the same per-pair lock as likes and blocks, or a row lock on the match, so a
-- block committed at the same moment is always seen. Nothing existing is changed by this.

create or replace function public.food4love_enforce_swipe_block()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.action in ('like', 'superlike') then
    perform public.food4love_lock_pair(new.swiper_id, new.swiped_id);
    if public.food4love_blocked_between(new.swiper_id, new.swiped_id) then
      raise exception 'food4love: these members cannot like each other (blocked)'
        using errcode = 'P0001', hint = 'member_block';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.food4love_enforce_match_block()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'matched' and (tg_op = 'INSERT' or old.status is distinct from 'matched') then
    perform public.food4love_lock_pair(new.user1_id, new.user2_id);
    if public.food4love_blocked_between(new.user1_id, new.user2_id) then
      raise exception 'food4love: a match cannot be active while a member block exists'
        using errcode = 'P0001', hint = 'member_block';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.food4love_enforce_message_match()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  v_one uuid;
  v_two uuid;
begin
  -- FOR SHARE waits for a concurrent unmatch/block of this match, then re-reads its final status
  select m.status, m.user1_id, m.user2_id into v_status, v_one, v_two
    from public.matches m where m.id = new.match_id for share;
  if v_status is distinct from 'matched' then
    raise exception 'food4love: this conversation has ended'
      using errcode = 'P0001', hint = 'match_ended';
  end if;
  if public.food4love_blocked_between(v_one, v_two) then
    raise exception 'food4love: this conversation has ended'
      using errcode = 'P0001', hint = 'member_block';
  end if;
  return new;
end;
$$;

drop trigger if exists food4love_swipes_enforce_block on public.swipes;
create trigger food4love_swipes_enforce_block
  before insert or update of action on public.swipes
  for each row execute function public.food4love_enforce_swipe_block();
drop trigger if exists food4love_matches_enforce_block on public.matches;
create trigger food4love_matches_enforce_block
  before insert or update of status on public.matches
  for each row execute function public.food4love_enforce_match_block();
drop trigger if exists food4love_messages_enforce_active_match on public.messages;
create trigger food4love_messages_enforce_active_match
  before insert on public.messages
  for each row execute function public.food4love_enforce_message_match();

revoke all on function public.food4love_lock_pair(uuid, uuid) from public, anon, authenticated;
revoke all on function public.food4love_blocked_between(uuid, uuid) from public, anon, authenticated;
revoke all on function public.food4love_enforce_swipe_block() from public, anon, authenticated;
revoke all on function public.food4love_enforce_match_block() from public, anon, authenticated;
revoke all on function public.food4love_enforce_message_match() from public, anon, authenticated;
grant execute on function public.food4love_lock_pair(uuid, uuid) to service_role;
grant execute on function public.food4love_blocked_between(uuid, uuid) to service_role;

-- ============================================================== self-check (aborts everything)
do $$
begin
  if has_table_privilege('authenticated', 'public.swipes', 'insert')
     or has_table_privilege('authenticated', 'public.swipes', 'update')
     or has_table_privilege('authenticated', 'public.swipes', 'delete')
     or has_table_privilege('authenticated', 'public.matches', 'insert')
     or has_table_privilege('authenticated', 'public.matches', 'update')
     or has_table_privilege('authenticated', 'public.matches', 'delete')
     or has_table_privilege('authenticated', 'public.member_blocks', 'insert') then
    raise exception 'members can still write swipes, matches or blocks';
  end if;
  if not has_table_privilege('authenticated', 'public.swipes', 'select') then
    raise exception 'members must still read their own swipes';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'swipes' and cmd <> 'SELECT') then
    raise exception 'a non-SELECT policy remains on swipes';
  end if;
  if has_function_privilege('authenticated', 'public.food4love_record_swipe(uuid, uuid, text)', 'execute')
     or has_function_privilege('authenticated', 'public.food4love_matchable_ids_for(uuid, uuid[])', 'execute')
     or has_function_privilege('authenticated', 'public.food4love_block_member(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'public.food4love_matchable_ids(uuid[])', 'execute') then
    raise exception 'a server-only marketplace function is callable by members or visitors';
  end if;
  if not has_function_privilege('authenticated', 'public.food4love_matchable_ids(uuid[])', 'execute') then
    raise exception 'members must be able to check discovery eligibility';
  end if;
  if has_function_privilege('authenticated', 'public.food4love_blocked_between(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'public.food4love_blocked_between(uuid, uuid)', 'execute') then
    raise exception 'block lookups must stay server-only (they would reveal who blocked whom)';
  end if;
  if (select count(*) from pg_trigger
       where not tgisinternal and tgenabled <> 'D'
         and tgname in ('food4love_swipes_enforce_block', 'food4love_matches_enforce_block',
                        'food4love_messages_enforce_active_match')) <> 3 then
    raise exception 'the database-level block and ended-match rules are not all active';
  end if;
end $$;

commit;

-- ============================================================== VERIFY (read-only, afterwards)
--   select relacl from pg_class where oid in ('public.swipes'::regclass, 'public.matches'::regclass);
--   select policyname, cmd from pg_policies where tablename in ('swipes', 'matches', 'member_blocks');
--   select proname from pg_proc where proname like 'food4love_%match%' or proname like 'food4love_%block%' or proname = 'food4love_record_swipe';
--   select count(*) from public.swipes; select count(*) from public.matches;   -- unchanged
--   select count(*) from public.notifications;                                -- unchanged
--
-- ============================================================== ROLLBACK (only if needed)
-- begin;
--   drop trigger if exists food4love_swipes_enforce_block on public.swipes;
--   drop trigger if exists food4love_matches_enforce_block on public.matches;
--   drop trigger if exists food4love_messages_enforce_active_match on public.messages;
--   drop function if exists public.food4love_enforce_swipe_block();
--   drop function if exists public.food4love_enforce_match_block();
--   drop function if exists public.food4love_enforce_message_match();
--   drop function if exists public.food4love_record_swipe(uuid, uuid, text);
--   drop function if exists public.food4love_end_match(uuid, uuid);
--   drop function if exists public.food4love_block_member(uuid, uuid);
--   drop function if exists public.food4love_unblock_member(uuid, uuid);
--   drop function if exists public.food4love_matchable_ids(uuid[]);
--   drop function if exists public.food4love_matchable_ids_for(uuid, uuid[]);
--   drop function if exists public.food4love_blocked_between(uuid, uuid);
--   drop function if exists public.food4love_lock_pair(uuid, uuid);
--   -- member_blocks: export it first if anyone has blocked someone, then:
--   drop table if exists public.member_blocks;
--   -- restore the previous like alert (no demo check): re-run notify_on_like from
--   -- supabase-migration-like-match-notifications.sql
--   -- matches: only if no row uses 'unmatched' (otherwise set those rows to 'blocked' first)
--   alter table public.matches drop constraint if exists matches_end_reason_check;
--   alter table public.matches drop constraint if exists matches_status_check;
--   alter table public.matches add constraint matches_status_check
--     check (status = any (array['pending', 'matched', 'expired', 'blocked']));
--   -- the ended_* columns may stay (unused) or be dropped
--   -- previous privileges (NOT recommended: re-opens direct writes):
--   -- create policy "Own swipes" on public.swipes for all to public using (auth.uid() = swiper_id);
--   -- grant insert, update, delete on public.swipes, public.matches to authenticated;
-- commit;
