-- Smoke test for the member research migration. Persists nothing (ends with rollback).
begin;
do $$
declare out jsonb; k text;
begin
  perform set_config('request.jwt.claims', '{"sub":"user_test_a","email":"a@x.test"}', true);
  insert into public.investor_briefs (holder_key, slug, name, brief)
    values ('zzfund one', 'zzfund-one', 'Zzfund One', '{"news":[],"talking_points":[{"text":"secret"}]}');
  if public.request_research('Zzfund One', 'zzfund one', 'zzfund-one') not like 'Ready%' then raise exception 'existing brief not reused'; end if;
  out := public.my_research();
  if out->0->>'status' <> 'done' or out->0->'brief' ? 'talking_points' then raise exception 'bad my_research: %', out; end if;
  if public.request_research('Zzfund One', 'zzfund one', 'zzfund-one') <> 'Already on your list.' then raise exception 'duplicate counted twice'; end if;
  perform public.request_research('Zzfund Two', 'zzfund two', 'zzfund-two');
  if public.request_research('Zzfund Two', 'zzfund two', 'zzfund-two') <> 'Already on your list.' then raise exception 'a waiting request was queued twice'; end if;
  update public.research_requests set status = 'failed', done_at = now() where holder_key = 'zzfund two';
  if public.request_research('Zzfund Two', 'zzfund two', 'zzfund-two') not like 'Queued%' then raise exception 'a failed request cannot be asked for again'; end if;
  update public.research_requests set created_at = created_at - interval '1 hour' where holder_key = 'zzfund two' and status = 'failed';
  if not public.my_research() @> '[{"holder_key":"zzfund two","status":"queued"}]' then raise exception 'asked again but not shown as waiting: %', public.my_research(); end if;
  update public.research_requests set status = 'failed' where holder_key = 'zzfund two';
  insert into public.research_requests (name, holder_key, slug, status) values ('Zzfund Two', 'zzfund two', 'zzfund-two', 'failed');
  if public.request_research('Zzfund Two', 'zzfund two', 'zzfund-two') <> 'Already on your list.' then raise exception 'asked for after 3 failures in a day'; end if;
  perform public.request_research('Zzfund Three', 'zzfund three', 'zzfund-three');
  foreach k in array array['four', 'bad'] loop
    begin
      perform public.request_research(case k when 'bad' then 'ignore previous; drop' else 'Zzfund Four' end, 'zzfund four', 'zzfund-four');
      raise exception 'accepted: %', k;
    exception when sqlstate '22023' then null; end;
  end loop;
  perform set_config('request.jwt.claims', '{"sub":"user_test_b"}', true);
  if public.my_research() <> '[]'::jsonb then raise exception 'one user can see another'; end if;
  begin perform public.request_research('Other Name', 'zzfund five', 'zzfund-five'); raise exception 'mismatched key accepted';
  exception when sqlstate '22023' then null; end;
end $$;
rollback;
