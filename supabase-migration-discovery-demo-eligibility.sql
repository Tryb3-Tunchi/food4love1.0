-- Allow explicitly designated demo profiles to appear in the normal swipe deck.
--
-- This only changes target eligibility. A signed-in actor must still be an adult-confirmed,
-- onboarded, non-demo, unsuspended member. Real targets still require adult confirmation.
-- Demo targets remain subject to role, onboarding, suspension and mutual-block checks.
-- No rows are inserted, updated or deleted. This migration is prepared for review and has NOT
-- been applied to production.

begin;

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
     and a.age_confirmed_at is not null
     and (coalesce(t.is_demo, false) or t.age_confirmed_at is not null)
     and not coalesce(a.is_demo, false)
     and not exists (
       select 1 from public.member_blocks b
        where (b.blocker_id = a.id and b.blocked_id = t.id)
           or (b.blocker_id = t.id and b.blocked_id = a.id))
$$;

-- Keep the signed-in discovery RPC, its id-only response, and its 100-id cap unchanged.
commit;

-- Read-only verification after the owner applies this migration:
-- select pg_get_functiondef('public.food4love_matchable_ids_for(uuid,uuid[])'::regprocedure);
-- Confirm real targets still require age_confirmed_at, demo targets are the only exception,
-- actors still require age_confirmed_at and cannot be demos, and the mutual block clause remains.
