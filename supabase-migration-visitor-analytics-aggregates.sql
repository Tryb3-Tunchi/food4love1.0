-- Visitor analytics: database-side aggregate functions (READ-ONLY) and one index.
--
-- PREPARED. Not applied to production. Tested on food4love-staging only.
-- Re-runnable, in any order, including AFTER supabase-migration-visitor-analytics-lifetime-counter.sql (it then leaves
-- that file's analytics_visitor_totals() alone). Adds NO table, NO column and NO data, and records nothing new. It only lets the admin
-- dashboard ask the database for counts instead of downloading up to 20,000-40,000 rows and counting
-- them in the browser-facing server (which silently under-counts past that size).
--
-- MEASUREMENT RULES (identical to src/lib/admin/intelligence/visitorMath.ts, which the tests compare with):
--   visitor ......... one random id per browser (localStorage). NOT a person: another browser, another
--                     device or cleared browser data is another visitor.
--   visit ........... one analytics session (restarts after 30 idle minutes; tabs of one browser share it).
--                     A visit belongs to the period in which it STARTED.
--   unique visitors . distinct visitor ids ACTIVE in the period: a visit that started in it, or one that began
--                     earlier and was still checking in during it (23:50 -> 00:10 counts on both Lagos days).
--   first-time ...... visitors in the period whose first retained visit started inside the period.
--   returning ....... visitors in the period whose first retained visit started before the period.
--   online now ...... distinct visitors with a heartbeat or event in the last N seconds (default 120).
--   Lifetime totals count what the retained history holds (see purge_old_intelligence_data, 400 days).
--
-- ACCESS: every function is callable by the server (service_role) only. anon and authenticated are
-- revoked explicitly, because Supabase grants EXECUTE on new functions to them by default.
--
-- BEFORE RUNNING: nothing else is required; the application works with or without this file (it falls
-- back to its earlier row-based calculation and says so).
--
-- ROLLBACK:
--   drop function if exists public.analytics_visitor_stats(timestamptz, timestamptz);
--   drop function if exists public.analytics_visitor_totals();
--   drop function if exists public.analytics_online_now(integer);
--   drop function if exists public.analytics_visitor_series(timestamptz, timestamptz, integer);
--   drop function if exists public.analytics_page_view_series(timestamptz, timestamptz, integer);
--   drop index if exists public.analytics_sessions_last_seen_idx;

begin;

-- "Who is online right now" filters on last_seen_at; the existing indexes cover started_at and visitor_id only.
create index if not exists analytics_sessions_last_seen_idx
  on public.analytics_sessions (last_seen_at desc);

-- ------------------------------------------------------------------------------------------ period
create or replace function public.analytics_visitor_stats(p_from timestamptz, p_to timestamptz)
returns table (
  visits bigint,
  unique_visitors bigint,
  first_time_visitors bigint,
  returning_visitors bigint,
  signed_in_visitors bigint,
  page_views bigint
)
language sql
stable
set search_path = public, pg_temp
as $$
  with in_period as (
    -- active in the period: started before it ends AND last checked in after it begins
    -- (this form lets the last_seen_at index do the work, so a long history is not scanned)
    select visitor_id,
           count(*) filter (where started_at >= p_from) as n,
           bool_or(user_id is not null) as signed_in
      from public.analytics_sessions
     where last_seen_at >= p_from and started_at < p_to
     group by visitor_id
  ),
  with_first as (
    select p.visitor_id, p.n, p.signed_in,
           (select min(s.started_at) from public.analytics_sessions s where s.visitor_id = p.visitor_id) as first_at
      from in_period p
  )
  select coalesce(sum(n), 0)::bigint,
         count(*)::bigint,
         (count(*) filter (where first_at >= p_from))::bigint,
         (count(*) filter (where first_at < p_from))::bigint,
         (count(*) filter (where signed_in))::bigint,
         (select count(*) from public.analytics_events e
           where e.name = 'page_view' and e.created_at >= p_from and e.created_at < p_to)::bigint
    from with_first
$$;

-- ------------------------------------------------------------------------------- everything retained
-- The 5-column version below is the retained-history figure. supabase-migration-visitor-analytics-lifetime-counter.sql
-- later REPLACES this function with an 8-column one (it adds the running counters). PostgreSQL cannot change a
-- function's result columns in place, so re-running THIS file after the counter migration would fail; and replacing
-- the 8-column version would silently drop the counters from the dashboard. So the 5-column version is only
-- (re)created while the counter migration has not been applied, and is otherwise left exactly as it is.
do $totals$
begin
  if to_regclass('public.analytics_lifetime_baseline') is not null then
    raise notice 'analytics_visitor_totals(): the lifetime-counter version is installed; left unchanged';
  else
    execute $fn$
create or replace function public.analytics_visitor_totals()
returns table (
  total_visits bigint,
  unique_visitors bigint,
  total_page_views bigint,
  first_recorded_at timestamptz,
  last_recorded_at timestamptz
)
language sql
stable
set search_path = public, pg_temp
as $$
  select count(*)::bigint,
         count(distinct visitor_id)::bigint,
         (select count(*) from public.analytics_events where name = 'page_view')::bigint,
         min(started_at),
         max(last_seen_at)
    from public.analytics_sessions
$$;
    $fn$;
  end if;
end;
$totals$;

-- ----------------------------------------------------------------------------------------- online now
create or replace function public.analytics_online_now(p_window_seconds integer default 120)
returns table (visitors_online bigint, signed_in_online bigint)
language sql
stable
set search_path = public, pg_temp
as $$
  select count(distinct visitor_id)::bigint,
         (count(distinct visitor_id) filter (where user_id is not null))::bigint
    from public.analytics_sessions
   where last_seen_at >= now() - make_interval(secs => greatest(10, least(coalesce(p_window_seconds, 120), 600)))
$$;

-- ------------------------------------------------------------------------------------------ trends
-- Buckets are counted from p_from in steps of p_step_seconds, exactly like the application's own charts
-- (bucket 0 starts at p_from), so the application zero-fills and labels them as before.
create or replace function public.analytics_visitor_series(p_from timestamptz, p_to timestamptz, p_step_seconds integer)
returns table (bucket_index integer, visits bigint, unique_visitors bigint)
language plpgsql
stable
set search_path = public, pg_temp
as $$
begin
  if p_step_seconds is null or p_step_seconds < 60 then
    raise exception 'step must be at least 60 seconds';
  end if;
  return query
    select floor(extract(epoch from (s.started_at - p_from)) / p_step_seconds)::integer as i,
           count(*)::bigint,
           count(distinct s.visitor_id)::bigint
      from public.analytics_sessions s
     where s.started_at >= p_from and s.started_at < p_to
     group by 1
     order by 1;
end;
$$;

create or replace function public.analytics_page_view_series(p_from timestamptz, p_to timestamptz, p_step_seconds integer)
returns table (bucket_index integer, page_views bigint)
language plpgsql
stable
set search_path = public, pg_temp
as $$
begin
  if p_step_seconds is null or p_step_seconds < 60 then
    raise exception 'step must be at least 60 seconds';
  end if;
  return query
    select floor(extract(epoch from (e.created_at - p_from)) / p_step_seconds)::integer as i,
           count(*)::bigint
      from public.analytics_events e
     where e.name = 'page_view' and e.created_at >= p_from and e.created_at < p_to
     group by 1
     order by 1;
end;
$$;

-- --------------------------------------------------------------------------------------------- access
revoke all on function public.analytics_visitor_stats(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.analytics_visitor_totals() from public, anon, authenticated;
revoke all on function public.analytics_online_now(integer) from public, anon, authenticated;
revoke all on function public.analytics_visitor_series(timestamptz, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.analytics_page_view_series(timestamptz, timestamptz, integer) from public, anon, authenticated;

grant execute on function public.analytics_visitor_stats(timestamptz, timestamptz) to service_role;
grant execute on function public.analytics_visitor_totals() to service_role;
grant execute on function public.analytics_online_now(integer) to service_role;
grant execute on function public.analytics_visitor_series(timestamptz, timestamptz, integer) to service_role;
grant execute on function public.analytics_page_view_series(timestamptz, timestamptz, integer) to service_role;

commit;

-- READ-ONLY CHECKS to run AFTER applying ------------------------------------------------------------
--   select count(*) from pg_proc where proname like 'analytics\_%' and pronamespace = 'public'::regnamespace;   -- 5
--   select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_can_run
--     from pg_proc p where p.proname like 'analytics\_%' and p.pronamespace = 'public'::regnamespace;          -- all false
--   select * from public.analytics_visitor_totals();
