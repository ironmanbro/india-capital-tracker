-- One-pagers get a graded "related entities" list (parents, funds, vehicles that invest into India).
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
    elsif k in ('leadership', 'india_offices', 'india_team', 'india_deals', 'news', 'red_flags', 'related') and jsonb_typeof(v) = 'array' then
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
  -- a link between firms is only usable if it says who, and how sure we are
  for f in select * from jsonb_array_elements(coalesce(p_brief->'related', '[]')) loop
    if coalesce(btrim(f->>'name'), '') = '' or coalesce(f->>'grade', '') not in ('confirmed', 'reported', 'possible') then
      raise exception 'each related entity needs a name and grade: %', left(f::text, 200) using errcode = bad; end if;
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
