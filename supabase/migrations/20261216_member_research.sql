-- Any signed-in (Clerk) user can ask for a deep one-pager. To be applied via the Supabase API after owner approval.
-- One brief per investor is shared: two users asking for the same one get the same research.
-- Members get no table access: they only go through the two functions below, and never see talking points.

create table if not exists public.research_interest (
  clerk_id text not null,
  email text check (char_length(email) <= 320),
  holder_key text not null,
  slug text not null,
  name text not null,
  created_at timestamptz not null default now(),
  primary key (clerk_id, holder_key)
);
alter table public.research_interest enable row level security;
create policy "owner reads interest" on public.research_interest for select to authenticated using (public.is_admin());
revoke all on public.research_interest from anon, authenticated;
grant select on public.research_interest to authenticated;

create or replace function public.request_research(p_name text, p_key text, p_slug text, p_email text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  me text := auth.jwt()->>'sub';
  bad constant text := '22023';
begin
  if me is null then raise exception 'Sign in first.' using errcode = bad; end if;
  p_name := btrim(p_name);
  -- The research task reads this name, so only plain company-name characters get through.
  if p_name is null or p_name !~ '^[[:alnum:] .,&()''/-]{2,80}$' then
    raise exception 'Use a company name: letters, numbers and . , & ( ) - only.' using errcode = bad; end if;
  -- The key and address must belong to the name, or one user could file research under another firm's page.
  if p_key is null or char_length(p_key) > 100 or position(split_part(p_key, ' ', 1) in lower(p_name)) = 0
     or p_slug is null or p_slug !~ '^[a-z0-9-]{1,100}$'
     or position(split_part(p_slug, '-', 1) in regexp_replace(lower(p_key), '[^a-z0-9]+', '-', 'g')) = 0 then
    raise exception 'That name could not be matched. Check the spelling.' using errcode = bad; end if;

  perform pg_advisory_xact_lock(hashtext(me));   -- so two clicks at once cannot pass the daily limit
  if exists (select 1 from research_interest where clerk_id = me and holder_key = p_key) then
    return 'Already on your list.'; end if;
  if (select count(*) from research_interest where clerk_id = me and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You can ask for 3 a day. Try again tomorrow.' using errcode = bad; end if;

  insert into research_interest (clerk_id, email, holder_key, slug, name)
    values (me, left(coalesce(auth.jwt()->>'email', p_email), 320), p_key, p_slug, p_name);
  if exists (select 1 from investor_briefs where holder_key = p_key) then return 'Ready now. Open it from your list.'; end if;
  if (select count(*) from research_requests where status = 'queued') >= 30 then
    raise exception 'The research queue is full. Try again later.' using errcode = bad; end if;
  insert into research_requests (name, holder_key, slug) values (p_name, p_key, p_slug)
    on conflict (holder_key) where status = 'queued' do nothing;
  return 'Queued. It appears here when ready.';
end $$;

create or replace function public.my_research() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', i.name, 'slug', coalesce(b.slug, i.slug), 'holder_key', i.holder_key,
    'status', case when b.holder_key is not null then 'done'
                   else coalesce((select r.status from research_requests r where r.holder_key = i.holder_key order by r.created_at desc limit 1), 'queued') end,
    'brief', b.brief - 'talking_points', 'researched_at', b.researched_at) order by i.created_at desc), '[]'::jsonb)
  from research_interest i left join investor_briefs b using (holder_key)
  where i.clerk_id = auth.jwt()->>'sub' $$;

revoke execute on function public.request_research(text, text, text, text), public.my_research() from public, anon;
grant execute on function public.request_research(text, text, text, text), public.my_research() to authenticated;
