-- How many research requests are waiting. Lets the free checker on the owner's computer poll without any secret.
create or replace function public.research_waiting() returns integer language sql stable security definer set search_path = public as
$$ select count(*)::int from research_requests where status = 'queued' $$;
revoke execute on function public.research_waiting() from public;
grant execute on function public.research_waiting() to anon, authenticated;
