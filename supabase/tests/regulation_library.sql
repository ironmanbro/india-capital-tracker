-- Smoke test for the regulation library migration. Persists nothing (ends with rollback).
begin;

insert into public.events (dedup_key, source, source_name, title, event_type, classifier, published_at)
values ('test-reglib-fiu-1', 'fiu', 'FIU-IND', 'Test FIU circular', 'regulation', 'rules', now()),
       ('test-reglib-fiu-2', 'fiu', 'FIU-IND', 'Test FIU circular 2', 'regulation', 'rules', now()),
       ('test-reglib-nse-1', 'nse', 'NSE', 'Test NSE circular', 'regulation', 'review', now());

update public.events set reg_number = 'F.No. TEST/1', supersedes_hint = '{old}' where dedup_key = 'test-reglib-fiu-1';

do $$
declare q jsonb; r jsonb; id1 bigint; id2 bigint; s record;
begin
  select id into id1 from public.events where dedup_key = 'test-reglib-fiu-1';
  select id into id2 from public.events where dedup_key = 'test-reglib-fiu-2';

  q := public.review_queue(10000);
  r := (select p from jsonb_array_elements(q->'pending') p where (p->>'id')::bigint = id1);
  if r is null then raise exception 'fiu row missing from review_queue'; end if;
  if r->>'reg_number' <> 'F.No. TEST/1' or r->'supersedes_hint' <> '["old"]'::jsonb then
    raise exception 'review_queue lacks reg_number/supersedes_hint: %', r; end if;

  perform public.apply_review(jsonb_build_array(
    jsonb_build_object('id', id1, 'relevant', true, 'event_types', jsonb_build_array('regulation'),
      'regulator', 'FIU-IND', 'instruments', jsonb_build_array('FPI'), 'topics', jsonb_build_array('KYC/AML'),
      'reg_status', 'unknown', 'reg_number', 'F.No. TEST/1', 'doc_type', 'circular', 'issued_on', '2026-12-01',
      'effective_on', null, 'summary', 'x'),
    jsonb_build_object('id', id2, 'relevant', true, 'event_types', jsonb_build_array('regulation'),
      'regulator', 'FIU-IND', 'topics', jsonb_build_array('Reporting'), 'reg_status', 'current', 'summary', 'y')));

  select * into s from public.stories where id = id1;
  if s.id is null then raise exception 'reviewed row missing from stories'; end if;
  if s.topics <> '{KYC/AML}' then raise exception 'topics wrong: %', s.topics; end if;
  if s.reg_status <> 'unknown' then raise exception 'reg_status wrong: %', s.reg_status; end if;
  if s.verified_on is not null then raise exception 'verified_on must be null'; end if;
  if s.reg_number <> 'F.No. TEST/1' then raise exception 'reg_number wrong'; end if;

  select * into s from public.stories where id = id2;
  if s.reg_status <> 'unknown' then raise exception 'requested current must be stored as unknown, got %', s.reg_status; end if;

  if not exists (select 1 from public.stories where source = 'nse' and title = 'Test NSE circular' and amount_usd_m is null) then
    raise exception 'nse regulation row without amount hidden from stories'; end if;
  if exists (select 1 from jsonb_array_elements(public.review_queue(10000)->'pending') p where (p->>'id')::bigint in (id1, id2)) then
    raise exception 'reviewed rows must leave the queue'; end if;
end $$;

rollback;
