-- Smoke test for 20261223_brief_funds_strategy. Persists nothing (ends with rollback).
begin;
do $$
declare id1 bigint; good jsonb; bad jsonb; s jsonb; f jsonb;
begin
  insert into public.research_requests (name, holder_key, slug) values ('Test Fund', 'test-fs-key', 'test-fs') returning id into id1;
  s := '{"value":"Buyouts","url":"https://a.test/s","as_of":"2026-12-01"}';
  f := '{"fund":"Test Fund III","closed_year":2021,"raised":"USD 1 billion","stage":"investing","url":"https://a.test/f","as_of":"2026-12-01"}';
  good := jsonb_build_object('funds', jsonb_build_array(f, f - 'stage' - 'closed_year' - 'raised'), 'strategy', jsonb_build_object('style', s),
    'talking_points', jsonb_build_array(jsonb_build_object('text', 'Ask', 'based_on', 'https://a.test/f')));
  foreach bad in array array[
    jsonb_build_object('funds', jsonb_build_array(f - 'fund')),
    jsonb_build_object('funds', jsonb_build_array(f - 'url')),
    jsonb_build_object('funds', jsonb_build_array(f - 'as_of')),
    jsonb_build_object('funds', jsonb_build_array(f || '{"url":"http://x.test"}')),
    jsonb_build_object('funds', jsonb_build_array(f || '{"stage":"raising"}')),
    jsonb_build_object('funds', jsonb_build_array(f || '{"closed_year":"soon"}')),
    jsonb_build_object('funds', jsonb_build_array(f || '{"bank_balance":"1"}')),
    jsonb_build_object('funds', f),
    jsonb_build_object('strategy', jsonb_build_object('salary', s)),
    jsonb_build_object('strategy', jsonb_build_object('style', s - 'url')),
    jsonb_build_object('strategy', jsonb_build_array(s))
  ] loop
    begin
      perform public.apply_brief(id1, bad);
      raise exception 'bad brief accepted: %', left(bad::text, 200);
    exception when sqlstate '22023' then null; end;
  end loop;
  if public.apply_brief(id1, good) <> 'ok' then raise exception 'good brief refused'; end if;
  perform set_config('request.jwt.claims', '{"sub":"user_test_b"}', true);
  if public.investor_brief('test-fs-key', null)->'brief' ? 'talking_points' then raise exception 'talking points leaked'; end if;
  if public.investor_brief('test-fs-key', null)->'brief'->'funds' is null then raise exception 'funds missing for members'; end if;
  if has_function_privilege('authenticated', 'public.apply_brief(bigint,jsonb)', 'execute') or has_function_privilege('anon', 'public.apply_brief(bigint,jsonb)', 'execute') then
    raise exception 'signed-in users can write briefs'; end if;
end $$;
rollback;
