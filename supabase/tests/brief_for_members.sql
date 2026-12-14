-- Smoke test for 20261220_brief_for_members. Persists nothing (ends with rollback).
begin;
do $$
declare out jsonb;
begin
  insert into public.investor_briefs (holder_key, slug, name, brief)
    values ('test-bm-key', 'test-bm', 'Test Fund', '{"news":[],"talking_points":[{"text":"Ask"}]}');

  perform set_config('request.jwt.claims', '{"sub":"user_test_b"}', true);   -- never asked for this one
  out := public.investor_brief('test-bm-key', null);
  if out is null then raise exception 'a signed-in user did not get the brief'; end if;
  if out->'brief' ? 'talking_points' then raise exception 'talking points leaked'; end if;
  if public.investor_brief(null, 'test-bm') is null then raise exception 'slug lookup failed'; end if;
  if public.investor_brief('another-key', 'test-bm') is not null then raise exception 'slug used although a key was given'; end if;
  if not exists (select 1 from jsonb_array_elements(public.brief_index()) e where e->>'holder_key' = 'test-bm-key') then raise exception 'missing from brief_index'; end if;

  insert into public.investor_briefs (holder_key, slug, name, brief) values ('test-bm-key 2', 'test-bm', 'Test Fund Two', '{}');
  if public.investor_brief(null, 'test-bm') is not null then raise exception 'a shared slug returned one of two briefs'; end if;
  delete from public.investor_briefs where holder_key = 'test-bm-key 2';

  update public.investor_briefs set hidden = true where holder_key = 'test-bm-key';
  if public.investor_brief('test-bm-key', null) is not null then raise exception 'hidden brief returned'; end if;
  if exists (select 1 from jsonb_array_elements(public.brief_index()) e where e->>'holder_key' = 'test-bm-key') then raise exception 'hidden brief listed'; end if;
  insert into public.research_interest (clerk_id, holder_key, slug, name) values ('user_test_b', 'test-bm-key', 'test-bm', 'Test Fund');
  if public.my_research()->0->'brief' <> 'null'::jsonb then raise exception 'hidden brief returned by my_research'; end if;

  perform set_config('request.jwt.claims', '{}', true);
  begin perform public.investor_brief('test-bm-key', null); raise exception 'no sub was accepted';
  exception when sqlstate '22023' then null; end;
  begin perform public.brief_index(); raise exception 'no sub was accepted';
  exception when sqlstate '22023' then null; end;

  if has_function_privilege('anon', 'public.investor_brief(text,text)', 'execute') or has_function_privilege('anon', 'public.brief_index()', 'execute') then
    raise exception 'anon can call'; end if;
end $$;
rollback;
