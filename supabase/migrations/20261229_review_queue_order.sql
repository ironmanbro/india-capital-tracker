-- The daily review handles at most 480 items; likely deals and rules now come before rows the keyword guess marked irrelevant.
do $do$
declare d text := pg_get_functiondef('public.review_queue(integer)'::regprocedure); n text;
begin
  n := replace(d, 'order by (event_type = ''recheck''), (coalesce', 'order by (event_type = ''recheck''), (event_type = ''irrelevant''), (coalesce');
  if n <> d then execute n; end if;
end $do$;
