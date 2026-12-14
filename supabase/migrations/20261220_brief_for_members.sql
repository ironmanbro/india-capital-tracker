-- Every signed-in user can read a saved brief, without talking points. The owner can hide a wrong one.
-- To be applied via the Supabase API after owner approval (apply_migration; no begin/commit here).

alter table public.investor_briefs add column if not exists hidden boolean not null default false;

create or replace function public.investor_brief(p_key text, p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.jwt()->>'sub' is null then raise exception 'Sign in first.' using errcode = '22023'; end if;
  -- the slug is only used when no key is known; two firms can give the same slug, and then neither is shown
  return (select jsonb_build_object('holder_key', holder_key, 'slug', slug, 'name', name, 'brief', brief - 'talking_points', 'checked', checked, 'researched_at', researched_at)
    from investor_briefs where not hidden and case when p_key is null then slug = p_slug else holder_key = p_key end
      and (p_key is not null or (select count(*) from investor_briefs d where d.slug = p_slug and not d.hidden) = 1));
end $$;

create or replace function public.brief_index() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.jwt()->>'sub' is null then raise exception 'Sign in first.' using errcode = '22023'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('holder_key', holder_key, 'slug', slug, 'name', name, 'researched_at', researched_at) order by researched_at desc), '[]'::jsonb)
    from investor_briefs where not hidden);
end $$;

-- A hidden brief must disappear from a member's own list too.
create or replace function public.my_research() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', i.name, 'slug', coalesce(b.slug, i.slug), 'holder_key', i.holder_key,
    'status', case when b.holder_key is not null then 'done'
                   else coalesce((select r.status from research_requests r where r.holder_key = i.holder_key order by r.created_at desc limit 1), 'queued') end,
    'brief', b.brief - 'talking_points', 'checked', b.checked, 'researched_at', b.researched_at) order by i.created_at desc), '[]'::jsonb)
  from research_interest i left join investor_briefs b on b.holder_key = i.holder_key and not b.hidden
  where i.clerk_id = auth.jwt()->>'sub' $$;

revoke execute on function public.investor_brief(text, text), public.brief_index() from public, anon;
grant execute on function public.investor_brief(text, text), public.brief_index() to authenticated;
