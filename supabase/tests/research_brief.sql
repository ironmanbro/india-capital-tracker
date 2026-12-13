-- Smoke test for the research brief migration. Persists nothing (ends with rollback).
begin;
do $$
declare id1 bigint; id2 bigint; good jsonb; bad jsonb; f jsonb;
begin
  insert into public.research_requests (name, holder_key, slug) values ('Test Fund', 'test-rb-key', 'test-rb') returning id into id1;
  begin
    insert into public.research_requests (name, holder_key, slug) values ('Test Fund', 'test-rb-key', 'test-rb');
    raise exception 'duplicate queued request was accepted';
  exception when unique_violation then null; end;

  if not exists (select 1 from jsonb_array_elements(public.research_queue()) q where (q->>'id')::bigint = id1) then
    -- the queue returns the 3 oldest, so older real requests can push the test row out
    if jsonb_array_length(public.research_queue()) < 3 then raise exception 'request missing from research_queue'; end if;
  end if;

  f := '{"value":"Singapore","url":"https://a.test/x","as_of":"2026-12-01"}';
  good := jsonb_build_object('basics', jsonb_build_object('hq', f), 'leadership', jsonb_build_array(f || '{"name":"A Person"}'),
    'red_flags', '[]'::jsonb, 'related', jsonb_build_array(f || '{"name":"A Fund","grade":"possible"}'), 'talking_points', jsonb_build_array(jsonb_build_object('text', 'Ask', 'based_on', 'https://a.test/x')));

  foreach bad in array array[
    '{}'::jsonb,
    '{"news":[],"red_flags":[]}'::jsonb,
    jsonb_build_object('news', jsonb_build_array(f || '{"url":"javascript:alert(1)"}')),
    jsonb_build_object('news', jsonb_build_array(f || '{"url":"http://x.test"}')),
    jsonb_build_object('news', jsonb_build_array(f - 'as_of')),
    jsonb_build_object('news', jsonb_build_array(f || '{"as_of":"2026-13-45"}')),
    jsonb_build_object('news', jsonb_build_array(f || '{"value":" "}')),
    jsonb_build_object('basics', jsonb_build_object('phone', f)),
    jsonb_build_object('gossip', jsonb_build_array(f)),
    jsonb_build_object('related', jsonb_build_array(f || '{"name":"A Fund"}')),
    jsonb_build_object('related', jsonb_build_array(f || '{"name":"A Fund","grade":"sure"}')),
    jsonb_build_object('related', jsonb_build_array(f || '{"grade":"possible"}')),
    good || jsonb_build_object('talking_points', (select jsonb_agg(good->'talking_points'->0) from generate_series(1, 4))),
    good || '{"talking_points":[{"text":"Ask","based_on":"https://elsewhere.test"}]}',
    jsonb_build_object('news', jsonb_build_array(f || jsonb_build_object('value', repeat('x', 110000))))
  ] loop
    begin
      perform public.apply_brief(id1, bad);
      raise exception 'bad brief accepted: %', left(bad::text, 200);
    exception when sqlstate '22023' then null; end;
  end loop;
  if (select status from public.research_requests where id = id1) <> 'queued' then raise exception 'rejected brief changed the request'; end if;

  if public.apply_brief(id1, good) <> 'ok' then raise exception 'good brief refused'; end if;
  if (select brief from public.investor_briefs where holder_key = 'test-rb-key') is distinct from good then raise exception 'brief not stored'; end if;
  if (select status from public.research_requests where id = id1) <> 'done' then raise exception 'request not marked done'; end if;

  insert into public.research_requests (name, holder_key, slug) values ('Test Fund', 'test-rb-key', 'test-rb') returning id into id2;
  perform public.fail_brief(id2, 'several firms match');
  if (select status from public.research_requests where id = id2) <> 'failed' then raise exception 'not marked failed'; end if;
  if (select brief from public.investor_briefs where holder_key = 'test-rb-key') is distinct from good then raise exception 'failed re-research lost the old brief'; end if;

  if has_table_privilege('anon', 'public.investor_briefs', 'select') or has_table_privilege('anon', 'public.research_requests', 'select') then raise exception 'anon can read'; end if;
  if has_function_privilege('authenticated', 'public.apply_brief(bigint,jsonb)', 'execute') then raise exception 'signed-in users can write briefs'; end if;
end $$;
rollback;
