-- The owner's "I opened the source and it matches" marks on a brief. Kept apart from brief, so new research does not wipe them.
alter table public.investor_briefs add column if not exists checked jsonb not null default '[]'::jsonb;
create or replace function public.my_research() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', i.name, 'slug', coalesce(b.slug, i.slug), 'holder_key', i.holder_key,
    'status', case when b.holder_key is not null then 'done'
                   else coalesce((select r.status from research_requests r where r.holder_key = i.holder_key order by r.created_at desc limit 1), 'queued') end,
    'brief', b.brief - 'talking_points', 'checked', b.checked, 'researched_at', b.researched_at) order by i.created_at desc), '[]'::jsonb)
  from research_interest i left join investor_briefs b using (holder_key)
  where i.clerk_id = auth.jwt()->>'sub' $$;
