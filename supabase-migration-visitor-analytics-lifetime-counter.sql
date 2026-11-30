-- Visitor analytics: cumulative ("recorded so far") counters that survive the retention purge.
--
-- PREPARED. Not applied to production. Tested on food4love-staging only.
-- REQUIRES supabase-migration-visitor-analytics-aggregates.sql first (it replaces analytics_visitor_totals()).
--
-- WHAT IT DOES
--   Counts each browser id ONCE, at the moment its first session is recorded, and counts every session once.
--   The counts are kept as plain numbers per Lagos calendar day. NO visitor id is stored anywhere new, so nothing
--   is retained beyond the existing retention window.
--   Lifetime unique browsers = baseline + sum(new_visitors);  lifetime visits = baseline + sum(visits).
--   (Adding daily DISTINCT visitor counts would count every returner again and again. This does not: a returning
--   visitor already has a session, so they add nothing.)
--
-- WHAT IT DOES NOT CHANGE
--   Retention is untouched: purge_old_intelligence_data() is not modified and nothing here schedules any deletion.
--   What the browser collects, consent and Global Privacy Control are untouched.
--
-- HOW DOUBLE COUNTING IS PREVENTED
--   * A per-visitor transaction lock (pg_advisory_xact_lock) serialises concurrent first sessions of one visitor:
--     the second waits until the first commits, then sees its row and adds nothing.
--   * The counter is updated inside the same transaction as the session insert, so a rollback undoes both.
--   * A repeated request with an existing session id is skipped by ON CONFLICT DO NOTHING and never fires the trigger.
--   * Deleting old sessions (the purge) does not touch the counters.
--
-- LIMITS (measurement, not bugs)
--   * A browser id is not a person. Cleared browser data, another browser or device, or an expired id (395 days) is a new id.
--   * Keep retention at least as long as an id lives (396+ days): shorter retention would make a returning visitor's
--     early sessions disappear and the visitor be counted again. Nothing here changes retention.
--   * Forged ids (random UUIDs sent to the public endpoint) inflate the counters and cannot be corrected afterwards,
--     because only counts are kept. The endpoint's rate limits are the protection.
--   * The counters count from the day this file is applied (the baseline is what existed then).
--
-- ROLLBACK (the dashboard then falls back to the retained-history figures by itself):
--   drop trigger if exists analytics_count_new_session on public.analytics_sessions;
--   drop function if exists public.analytics_count_new_session();
--   drop table if exists public.analytics_new_visitors_daily, public.analytics_lifetime_baseline;
--   -- and restore the 5-column analytics_visitor_totals() from supabase-migration-visitor-analytics-aggregates.sql

begin;

do $$
begin
  if to_regprocedure('public.analytics_visitor_totals()') is null then
    raise exception 'Run supabase-migration-visitor-analytics-aggregates.sql first.';
  end if;
end;
$$;

-- No session can be inserted between taking the baseline and creating the trigger (the trigger needs this lock too).
lock table public.analytics_sessions in share row exclusive mode;

create table if not exists public.analytics_new_visitors_daily (
  day date primary key,                                   -- Lagos calendar day
  new_visitors integer not null default 0 check (new_visitors >= 0),
  visits integer not null default 0 check (visits >= 0)
);

create table if not exists public.analytics_lifetime_baseline (
  id boolean primary key default true check (id),         -- exactly one row
  baseline_unique bigint not null check (baseline_unique >= 0),
  baseline_visits bigint not null check (baseline_visits >= 0),
  set_at timestamptz not null default now()
);

-- Written ONCE (a re-run never resets it): what was already recorded when the counters were installed.
insert into public.analytics_lifetime_baseline (id, baseline_unique, baseline_visits)
select true, count(distinct visitor_id), count(*) from public.analytics_sessions
on conflict (id) do nothing;

alter table public.analytics_new_visitors_daily enable row level security;
alter table public.analytics_lifetime_baseline enable row level security;
revoke all on public.analytics_new_visitors_daily from public, anon, authenticated;
revoke all on public.analytics_lifetime_baseline from public, anon, authenticated;
grant select on public.analytics_new_visitors_daily to service_role;
grant select on public.analytics_lifetime_baseline to service_role;

create or replace function public.analytics_count_new_session()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  lagos_day date := (new.started_at at time zone 'Africa/Lagos')::date;
  first_ever boolean;
begin
  -- One visitor at a time. The lock is released at commit or rollback; the check below then sees any session the
  -- previous holder committed, so two simultaneous first sessions of one visitor add exactly one.
  perform pg_advisory_xact_lock(hashtextextended('f4l-visitor:' || new.visitor_id::text, 0));

  first_ever := not exists (
    select 1 from public.analytics_sessions s
     where s.visitor_id = new.visitor_id and s.id <> new.id
  );

  insert into public.analytics_new_visitors_daily as d (day, new_visitors, visits)
  values (lagos_day, case when first_ever then 1 else 0 end, 1)
  on conflict (day) do update
    set new_visitors = d.new_visitors + excluded.new_visitors,
        visits = d.visits + 1;
  return null;
end;
$$;

revoke all on function public.analytics_count_new_session() from public, anon, authenticated;

drop trigger if exists analytics_count_new_session on public.analytics_sessions;
create trigger analytics_count_new_session
  after insert on public.analytics_sessions
  for each row execute function public.analytics_count_new_session();

-- Same function, three more columns. (Return columns cannot change in place, so it is replaced.)
drop function if exists public.analytics_visitor_totals();
create function public.analytics_visitor_totals()
returns table (
  total_visits bigint,
  unique_visitors bigint,
  total_page_views bigint,
  first_recorded_at timestamptz,
  last_recorded_at timestamptz,
  lifetime_visits bigint,
  lifetime_unique_visitors bigint,
  counted_since timestamptz
)
language sql
stable
set search_path = public, pg_temp
as $$
  select count(*)::bigint,
         count(distinct visitor_id)::bigint,
         (select count(*) from public.analytics_events where name = 'page_view')::bigint,
         min(started_at),
         max(last_seen_at),
         (select b.baseline_visits + coalesce((select sum(visits) from public.analytics_new_visitors_daily), 0)
            from public.analytics_lifetime_baseline b)::bigint,
         (select b.baseline_unique + coalesce((select sum(new_visitors) from public.analytics_new_visitors_daily), 0)
            from public.analytics_lifetime_baseline b)::bigint,
         (select set_at from public.analytics_lifetime_baseline)
    from public.analytics_sessions
$$;

revoke all on function public.analytics_visitor_totals() from public, anon, authenticated;
grant execute on function public.analytics_visitor_totals() to service_role;

commit;

-- READ-ONLY CHECKS to run AFTER applying ------------------------------------------------------------
--   select * from public.analytics_lifetime_baseline;                                  -- one row
--   select count(*) from pg_trigger where tgname = 'analytics_count_new_session';       -- 1
--   select has_function_privilege('anon', 'public.analytics_visitor_totals()', 'execute'); -- f
