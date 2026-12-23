-- Site usage for the owner's Users tab: totals only, never a visitor id. Same protection as activity_summary():
-- the database checks is_admin(), and visitors who are not signed in cannot run it at all. Reads site_visits; changes nothing.
-- A visit is one page load (record_visit keeps at most one a minute per browser). Weeks run Monday to Sunday, India time.
-- In a week, "new" means the browser's first ever visit fell in that week; "returning" means it fell in an earlier week.
-- shortcut: reads the whole visits table to find first visits; store first_seen per visitor if it passes a few hundred thousand rows.
create or replace function public.usage_summary() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare
  this_week date := date_trunc('week', now() at time zone 'Asia/Kolkata')::date;
  from_week date := this_week - 77;   -- 12 weeks, counting this one
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return (
    with v as (select visitor, at at time zone 'Asia/Kolkata' as t from site_visits),
    f as (select visitor, date_trunc('week', min(t))::date as first_week from v group by visitor),
    w as (select v.visitor, v.t, date_trunc('week', v.t)::date as week, f.first_week from v join f using (visitor) where v.t >= from_week),
    p as (select visitor, count(*) as n, count(distinct t::date) as days from w group by visitor)
    select jsonb_build_object(
      'as_of', now(), 'this_week', this_week, 'tracking_since', (select min(at) from site_visits),
      'visits', (select count(*) from w), 'visitors', (select count(*) from p),
      'came_back', (select count(*) from p where days > 1),
      'once', (select count(*) from p where n = 1),
      'top_visits', (select max(n) from p),
      'weeks', coalesce((select jsonb_agg(x order by x.week) from (select week, count(*) as visits, count(distinct visitor) as visitors,
          count(distinct visitor) filter (where first_week = week) as new_visitors,
          count(distinct visitor) filter (where first_week < week) as returning_visitors from w group by week) x), '[]'),
      'hours', coalesce((select jsonb_agg(x order by x.hour) from (select extract(hour from t)::int as hour, count(*) as visits from w group by 1) x), '[]')));
end $function$;
revoke execute on function public.usage_summary() from public, anon;
grant execute on function public.usage_summary() to authenticated;
