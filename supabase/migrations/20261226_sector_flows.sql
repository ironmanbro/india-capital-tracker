-- FPI money by sector, one small row per sector and fortnight, for the Sector pages (NSDL's fortnightly sector report).
-- Each report carries its own period and the one before it, so a missed report is partly filled by the next one.
create or replace function public.sector_flows() returns jsonb
language sql stable security definer set search_path = public as $$
  with raw as (
    select data->>'Sectors' as s, k.key, nullif(replace(k.value, ',', ''), '')::numeric as v
    from feed_records, jsonb_each_text(data) k
    where dataset = 'fpi_sector_hist' and k.key ~ '^(AUC as on|Net Investment) .*_IN (USD Mn|INR Cr\.)_Total$'),
  p as (
    select s, to_date(regexp_replace(substring(key from '^(?:AUC as on|Net Investment) (.*?)_IN'), ' \d\d-', ' '), 'Month DD, YYYY') as d,
      case when key like 'AUC%' then 'auc' else 'net' end || case when key like '%USD Mn%' then '_usd' else '_cr' end as f, max(v) as v
    from raw group by 1, 2, 3),
  r as (select s, d, jsonb_object_agg(f, v) || jsonb_build_object('s', s, 'd', d) as j from p group by s, d)
  select coalesce(jsonb_agg(j order by s, d), '[]'::jsonb) from r
$$;
revoke all on function public.sector_flows() from public;
grant execute on function public.sector_flows() to anon, authenticated;
