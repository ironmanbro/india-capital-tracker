-- Two public reads that used the most processor time per call. Same rows, less work, except three holders matched to the wrong one of two like-named funds.

-- 1. Holder to FPI register match: the cleaned name was worked out for all 12,500 funds on every read. Now it is stored in an index.
create index if not exists fpi_registry_norm_name on public.fpi_registry (public.norm_name(name));
analyze public.fpi_registry;
-- Two funds can share a cleaned name and a year. The one with the holder's exact name wins (it used to depend on the row order).
create or replace view public.holder_registry with (security_invoker = true) as
select distinct on (h.holder) h.holder, r.name as registry_name, r.country, r.category, r.sub_category, r.reg_no, r.reg_year, r.valid_upto, r.status
from (select distinct holder from public.shareholdings) h
join public.fpi_registry r on public.norm_name(r.name) = public.norm_name(h.holder) and public.norm_name(h.holder) <> ''
order by h.holder, r.reg_year, lower(r.name) = lower(h.holder) desc, r.reg_no desc;

-- 2. Sector flows: a cheap ending check runs before the slow pattern, which only 8 of each row's 100 labels can match.
create or replace view public.fpi_sector_equity with (security_invoker = on) as
with cells as (
  select r.as_of::date as report, r.data->>'Sectors' as sector, r.data->>'_stamp' as stamp,
    to_date(regexp_replace(substring(k.key from '^(?:AUC as on|Net Investment) (.*?)_IN'), ' \d\d-', ' '), 'Month DD, YYYY') as as_of,
    case when k.key like 'AUC%' then 'auc' else 'net' end || case when k.key like '%USD Mn%' then '_usd' else '_cr' end as f,
    replace(nullif(k.value, '-'), ',', '')::int as v
  from feed_records r, jsonb_each_text(r.data) k
  where r.dataset = 'fpi_sector_hist' and k.key like '%\_Equity' and k.key ~ '^(AUC as on|Net Investment) .*_IN (USD Mn|INR Cr\.)_Equity$' and k.value <> ''),
live as (
  select distinct on (as_of, sector) as_of, sector,
    max(v) filter (where f = 'net_cr') as net_equity_inr_cr, max(v) filter (where f = 'net_usd') as net_equity_usd_mn,
    max(v) filter (where f = 'auc_cr') as auc_equity_inr_cr, max(v) filter (where f = 'auc_usd') as auc_equity_usd_mn,
    'https://www.fpi.nsdl.co.in/web/StaticReports/Fortnightly_Sector_wise_FII_Investment_Data/FIIInvestSector_' || stamp || '.html' as source_url
  from cells group by as_of, sector, report, stamp order by as_of, sector, report desc)
select * from live
union all
select a.as_of, a.sector, a.net_equity_inr_cr, a.net_equity_usd_mn, a.auc_equity_inr_cr, a.auc_equity_usd_mn, a.source_url
from fpi_sector_archive a where not exists (select 1 from live l where l.as_of = a.as_of and l.sector = a.sector);
