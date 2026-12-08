-- Smoke test for the before/after migration. Persists nothing (ends with rollback).
begin;
insert into public.events (dedup_key, source, source_name, title, event_type, classifier, published_at)
values ('test-ba-1', 'sebi', 'SEBI', 'Test BA 1', 'regulation', 'rules', now()),
       ('test-ba-2', 'sebi', 'SEBI', 'Test BA 2', 'regulation', 'rules', now()),
       ('test-ba-3', 'news', 'Test', 'Test BA deal', 'entry', 'rules', now());
do $$
declare i1 bigint; i2 bigint; i3 bigint; s record;
begin
  select id into i1 from public.events where dedup_key = 'test-ba-1';
  select id into i2 from public.events where dedup_key = 'test-ba-2';
  select id into i3 from public.events where dedup_key = 'test-ba-3';
  perform public.apply_review(jsonb_build_array(
    jsonb_build_object('id', i1, 'relevant', true, 'event_types', jsonb_build_array('regulation'), 'summary', 'x',
      'change_before', '   limit was 10%   ', 'change_after', repeat('a', 500), 'change_quote', repeat('q', 400),
      'change_checked_on', '2026-12-01'),
    jsonb_build_object('id', i2, 'relevant', true, 'event_types', jsonb_build_array('regulation'), 'summary', 'y',
      'change_before', '', 'change_after', '  ', 'change_quote', null),
    jsonb_build_object('id', i3, 'relevant', true, 'event_types', jsonb_build_array('entry'), 'summary', 'd',
      'change_before', 'b', 'change_after', 'a', 'change_quote', 'q')));
  select * into s from public.stories where id = i1;
  if s.change_before is distinct from 'limit was 10%' then raise exception 'before not trimmed: [%]', s.change_before; end if;
  if length(s.change_after) <> 400 then raise exception 'after not capped: %', length(s.change_after); end if;
  if length(s.change_quote) <> 300 then raise exception 'quote not capped: %', length(s.change_quote); end if;
  if s.change_checked_on is not null then raise exception 'change_checked_on must never be set by review'; end if;
  select * into s from public.stories where id = i2;
  if s.change_before is not null or s.change_after is not null or s.change_quote is not null then
    raise exception 'empty/blank must become null'; end if;
  select * into s from public.stories where id = i3;
  if s.change_before is not null or s.change_after is not null or s.change_quote is not null then
    raise exception 'non-regulation rows must not get change_* values'; end if;
end $$;
rollback;
