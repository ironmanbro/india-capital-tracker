-- FPI "by year" chart: count by reg_year (every row has it), not registered_on (only known for about three years).
do $$
declare d text := pg_get_functiondef('public.home_summary()'::regprocedure);
  old text := 'select extract(year from registered_on)::int y, count(*) n from fpi_registry where registered_on >= ''2015-01-01'' group by 1';
begin
  if position(old in d) = 0 then raise exception 'home_summary: reg_by_year query not found'; end if;
  execute replace(d, old, 'select reg_year y, count(*) n from fpi_registry where reg_year is not null group by 1');
end $$;
