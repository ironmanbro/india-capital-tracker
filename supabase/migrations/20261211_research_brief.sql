-- Investor research brief: a request queue the owner fills and the briefs a Claude task writes back. Owner only.
-- To be applied via the Supabase API after owner approval (apply_migration; no begin/commit here).

create table if not exists public.research_requests (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 2 and 200),
  holder_key text not null check (char_length(holder_key) between 1 and 200),
  slug text not null check (char_length(slug) between 1 and 100),
  status text not null default 'queued' check (status in ('queued', 'done', 'failed')),
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create unique index if not exists research_requests_one_queued on public.research_requests (holder_key) where status = 'queued';

create table if not exists public.investor_briefs (
  holder_key text primary key,
  slug text not null,
  name text not null,
  brief jsonb not null,
  researched_at timestamptz not null default now()
);

alter table public.research_requests enable row level security;
alter table public.investor_briefs enable row level security;
create policy "owner only requests" on public.research_requests for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "owner only briefs" on public.investor_briefs for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.research_requests, public.investor_briefs from anon, authenticated;
grant select, insert, update, delete on public.research_requests, public.investor_briefs to authenticated;

create or replace function public.research_queue() returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by created_at, id), '[]'::jsonb)
  from (select id, name, created_at from research_requests where status = 'queued' order by created_at, id limit 3) q $$;

-- The only way a brief gets written by the task. Every rejection is sqlstate 22023.
create or replace function public.apply_brief(p_id bigint, p_brief jsonb) returns text language plpgsql set search_path = public as $$
declare
  r research_requests; k text; v jsonb; f jsonb; facts jsonb := '[]';
  bad constant text := '22023';
begin
  select * into r from research_requests where id = p_id and status = 'queued' for update;
  if not found then raise exception 'no queued request %', p_id using errcode = bad; end if;
  if jsonb_typeof(p_brief) is distinct from 'object' or octet_length(p_brief::text) > 100000 then
    raise exception 'brief must be an object under 100 kB' using errcode = bad; end if;
  for k, v in select * from jsonb_each(p_brief) loop
    if k = 'basics' and jsonb_typeof(v) = 'object' then
      if exists (select 1 from jsonb_object_keys(v) b where b not in ('founded', 'hq', 'business', 'aum', 'revenue', 'valuation')) then
        raise exception 'unknown key in basics' using errcode = bad; end if;
      facts := facts || coalesce((select jsonb_agg(value) from jsonb_each(v)), '[]');
    elsif k in ('leadership', 'india_offices', 'india_team', 'india_deals', 'news', 'red_flags') and jsonb_typeof(v) = 'array' then
      facts := facts || v;
    elsif k <> 'talking_points' or jsonb_typeof(v) <> 'array' then
      raise exception 'unknown or malformed key %', k using errcode = bad;
    end if;
  end loop;
  -- an empty result must not replace an earlier brief; the task should call fail_brief instead
  if jsonb_array_length(facts) = 0 then raise exception 'brief has no facts' using errcode = bad; end if;
  for f in select * from jsonb_array_elements(facts) loop
    if coalesce(btrim(f->>'value'), '') = '' or coalesce(f->>'url', '') !~ '^https://' or coalesce(f->>'as_of', '') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'every fact needs value, https url and as_of: %', left(f::text, 200) using errcode = bad; end if;
    begin perform (f->>'as_of')::date;
    exception when others then raise exception 'as_of is not a date: %', f->>'as_of' using errcode = bad; end;
  end loop;
  if jsonb_array_length(coalesce(p_brief->'talking_points', '[]')) > 3 then raise exception 'at most 3 talking points' using errcode = bad; end if;
  for f in select * from jsonb_array_elements(coalesce(p_brief->'talking_points', '[]')) loop
    if coalesce(btrim(f->>'text'), '') = '' or not exists (select 1 from jsonb_array_elements(facts) x where x->>'url' = f->>'based_on') then
      raise exception 'each talking point needs text and a based_on url used by a fact' using errcode = bad; end if;
  end loop;
  insert into investor_briefs (holder_key, slug, name, brief) values (r.holder_key, r.slug, r.name, p_brief)
    on conflict (holder_key) do update set slug = excluded.slug, name = excluded.name, brief = excluded.brief, researched_at = now();
  update research_requests set status = 'done', done_at = now(), note = null where id = p_id;
  return 'ok';
end $$;

create or replace function public.fail_brief(p_id bigint, p_note text) returns text language plpgsql set search_path = public as $$
begin
  update research_requests set status = 'failed', note = left(p_note, 1000), done_at = now() where id = p_id and status = 'queued';
  if not found then raise exception 'no queued request %', p_id using errcode = '22023'; end if;
  return 'ok';
end $$;

revoke execute on function public.research_queue(), public.apply_brief(bigint, jsonb), public.fail_brief(bigint, text) from public, anon, authenticated;
