-- Smoke test for the regulation library migration. Persists nothing (ends with rollback).
begin;

insert into public.events (dedup_key, source, source_name, title, event_type, classifier, published_at, reg_number, supersedes_hint)
values ('test-reglib-fiu-1', 'fiu', 'FIU-IND', 'Test FIU circular', 'regulation', 'rules', now(), 'F.No. TEST/1', '{old}'),
       ('test-reglib-fiu-2', 'fiu', 'FIU-IND', 'Test FIU circular 2', 'regulation', 'rules', now(), null, '{}'),
       ('test-reglib-nse-1', 'nse', 'NSE', 'Test NSE circular', 'regulation', 'rules', now(), null, '{}'),
       ('test-reglib-news-1', 'news', 'Test', 'Test deal', 'entry', 'rules', now(), 'KEEP/1', '{}');
update public.events set reg_status = 'amended', topics = '{Tax}' where dedup_key = 'test-reglib-news-1';

do $$
declare q jsonb; r jsonb; id1 bigint; id2 bigint; id3 bigint; id4 bigint; s record;
begin
  select id into id1 from public.events where dedup_key = 'test-reglib-fiu-1';
  select id into id2 from public.events where dedup_key = 'test-reglib-fiu-2';
  select id into id3 from public.events where dedup_key = 'test-reglib-nse-1';
  select id into id4 from public.events where dedup_key = 'test-reglib-news-1';

  -- queue exposes the new fields
  q := public.review_queue(10000);
  r := (select p from jsonb_array_elements(q->'pending') p where (p->>'id')::bigint = id1);
  if r is null then raise exception 'fiu row missing from review_queue'; end if;
  if r->>'reg_number' is distinct from 'F.No. TEST/1' or r->'supersedes_hint' is distinct from '["old"]'::jsonb then
    raise exception 'review_queue lacks reg_number/supersedes_hint: %', r; end if;

  -- unreviewed regulation rows from the new sources are not published
  if exists (select 1 from public.stories where id in (id1, id2, id3)) then
    raise exception 'unreviewed regulation rows must not appear in stories'; end if;

  perform public.apply_review(jsonb_build_array(
    jsonb_build_object('id', id1, 'relevant', true, 'event_types', jsonb_build_array('regulation'),
      'regulator', 'FIU-IND', 'instruments', jsonb_build_array('FPI'),
      'topics', jsonb_build_array('KYC/AML', 'Bogus topic', null, 5),
      'reg_status', 'unknown', 'reg_number', 'AI/OVERWRITE', 'doc_type', 'circular', 'issued_on', '2026-12-01',
      'effective_on', null, 'summary', 'x'),
    jsonb_build_object('id', id2, 'relevant', true, 'event_types', jsonb_build_array('regulation'),
      'regulator', 'FIU-IND', 'topics', jsonb_build_array('Reporting'), 'reg_status', 'current',
      'reg_number', 'AI/FILL', 'summary', 'y'),
    jsonb_build_object('id', id3, 'relevant', true, 'event_types', jsonb_build_array('regulation'),
      'regulator', 'NSE', 'reg_status', 'bogus', 'summary', 'z'),
    jsonb_build_object('id', id4, 'relevant', true, 'event_types', jsonb_build_array('entry'),
      'topics', jsonb_build_array('FEMA'), 'reg_status', 'superseded', 'reg_number', 'AI/DEAL', 'summary', 'd')));

  select * into s from public.stories where id = id1;
  if s.id is null then raise exception 'reviewed row missing from stories'; end if;
  if s.topics is distinct from '{KYC/AML}' then raise exception 'topics wrong (taxonomy filter): %', s.topics; end if;
  if s.reg_status is distinct from 'unknown' then raise exception 'reg_status wrong: %', s.reg_status; end if;
  if s.verified_on is not null then raise exception 'verified_on must be null'; end if;
  if s.reg_number is distinct from 'F.No. TEST/1' then raise exception 'scraped reg_number overwritten: %', s.reg_number; end if;

  select * into s from public.stories where id = id2;
  if s.reg_status is distinct from 'unknown' then raise exception 'requested current must be stored as unknown, got %', s.reg_status; end if;
  if s.reg_number is distinct from 'AI/FILL' then raise exception 'blank reg_number not filled: %', s.reg_number; end if;

  select * into s from public.stories where id = id3;
  if s.id is null then raise exception 'reviewed nse regulation row without amount hidden from stories'; end if;
  if s.reg_status is distinct from 'unknown' then raise exception 'invalid reg_status must leave default, got %', s.reg_status; end if;

  select * into s from public.stories where id = id4;
  if s.reg_status is distinct from 'amended' or s.topics is distinct from '{Tax}' or s.reg_number is distinct from 'KEEP/1' then
    raise exception 'deal item must keep reg_status/topics/reg_number: % % %', s.reg_status, s.topics, s.reg_number; end if;

  if exists (select 1 from jsonb_array_elements(public.review_queue(10000)->'pending') p where (p->>'id')::bigint in (id1, id2, id3)) then
    raise exception 'reviewed rows must leave the queue'; end if;

  -- the CHECK constraint rejects invalid values
  begin
    update public.events set reg_status = 'bogus' where id = id1;
    raise exception 'check constraint did not fire';
  exception when check_violation then null;
  end;
end $$;

rollback;
