-- Smoke test for 20261222_auto_research. Persists nothing (ends with rollback). Uses a throwaway worker token.
begin;
do $$
declare c jsonb := '{"name":"Test Auto Fund","key":"test-auto-key","slug":"test-auto"}';
  ask constant text := 'smoke-test-token';
begin
  insert into private.worker_key values (sha256(convert_to(ask, 'UTF8')));
  -- clear the way inside this transaction only
  update public.research_requests set status = 'done' where status = 'queued';
  update public.research_requests set auto = false where auto;

  if public.research_worker(ask, 'enqueue', null, c) <> 'true'::jsonb then raise exception 'good candidate refused'; end if;
  if not (select auto from public.research_requests where holder_key = 'test-auto-key' and status = 'queued') then raise exception 'not marked auto'; end if;
  if public.research_worker(ask, 'enqueue', null, c || '{"key":"test-auto-other"}') <> 'false'::jsonb then raise exception 'queued twice over'; end if;
  update public.research_requests set status = 'done' where holder_key = 'test-auto-key';

  insert into public.research_requests (name, holder_key, slug, status, auto) select 'Test ' || g, 'test-auto-' || g, 't', 'done', true from generate_series(1, 4) g;
  if public.research_worker(ask, 'enqueue', null, c) <> 'false'::jsonb then raise exception 'daily limit ignored'; end if;
  update public.research_requests set auto = false where holder_key like 'test-auto%';

  insert into public.investor_briefs (holder_key, slug, name, brief) values ('test-auto-key', 'test-auto', 'Test Auto Fund', '{}');
  if public.research_worker(ask, 'enqueue', null, c) <> 'false'::jsonb then raise exception 'fresh brief researched again'; end if;
  delete from public.investor_briefs where holder_key = 'test-auto-key';

  insert into public.research_requests (name, holder_key, slug, status, done_at) values ('Test Auto Fund', 'test-auto-key', 'test-auto', 'failed', now());
  if public.research_worker(ask, 'enqueue', null, c) <> 'false'::jsonb then raise exception 'recent failure retried'; end if;
end $$;
rollback;
