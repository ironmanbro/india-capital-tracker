do $$
begin
  execute replace(pg_get_functiondef('public.home_summary()'::regprocedure),
    'select reg_year y, count(*) n from fpi_registry where reg_year is not null group by 1',
    'select extract(year from registered_on)::int y, count(*) n from fpi_registry where registered_on >= ''2015-01-01'' group by 1');
end $$;
