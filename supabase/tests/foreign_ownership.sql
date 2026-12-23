-- Rolls back: always ends in an error, "PASS" when the view keeps only the real move.
do $$
declare got text;
begin
  insert into public.foreign_ownership (symbol, company, quarter_end, fpi_cat1_pct, fpi_cat2_pct, fdi_pct, total_shares, source_url) values
    ('T_REAL','t','2026-06-30',20,4,5,1000,'https://example.com'), ('T_REAL','t','2026-09-30',16,3,5,1000,'https://example.com'),
    ('T_SPLIT','t','2026-06-30',20,4,5,1000,'https://example.com'), ('T_SPLIT','t','2026-09-30',16,3,5,2000,'https://example.com'),
    ('T_RECLASS','t','2026-06-30',20,4,5,1000,'https://example.com'), ('T_RECLASS','t','2026-09-30',16,3,10,1000,'https://example.com'),
    ('T_GAP','t','2026-03-31',20,4,5,1000,'https://example.com'), ('T_GAP','t','2026-09-30',16,3,5,1000,'https://example.com'),
    ('T_NOCAT','t','2026-06-30',20,4,5,1000,'https://example.com'), ('T_NOCAT','t','2026-09-30',16,null,5,1000,'https://example.com');
  select string_agg(symbol || ' ' || previous_fpi_pct || '>' || fpi_pct || ' ' || change_pp, ',') into got
    from public.foreign_ownership_moves where symbol like 'T\_%';
  raise exception '%', case when got = 'T_REAL 24>19 -5' then 'PASS' else 'FAIL: ' || coalesce(got, 'none') end;
end $$;
