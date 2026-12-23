-- One call for a country page: the briefing figures plus FDI by year (DPIIT), FPI holdings (NSDL top 10) and outbound detail (RBI).
-- Applied to the live database on 23 December 2026.
-- RBI spells two places differently from the other sources (HONGKONG, CAYMAN ISLAND), DPIIT writes USA.
create or replace function public.country_page(c text) returns jsonb
language sql stable security definer set search_path = public as $$
with n as (select upper(case c when 'United States' then 'UNITED STATES OF AMERICA' when 'UAE' then 'UNITED ARAB EMIRATES' else c end) as name,
   case c when 'Hong Kong' then 'HONGKONG' when 'Cayman Islands' then 'CAYMAN ISLAND' end as rbi,
   case c when 'United States' then 'USA' else c end as dpiit),
 m as (select max(month) as last from odi_monthly),
 a as (select d.* from odi_deals d, n, m where upper(d.country) in (n.name, n.rbi) and d.month > m.last - interval '24 months'),
 o as (select a.* from a, m where a.month > m.last - interval '12 months'),
 h as (select r, f.loaded_at from feed_records f, jsonb_array_elements(f.data->0->'rows') r where f.dataset = 'nsdl' and f.key = 'fpi_auc_country_top10')
select public.country_brief(c) || jsonb_build_object(
 'fdi', (select jsonb_agg(jsonb_build_object('fy', d.fy, 'usd_m', d.usd_m, 'edition', d.edition) order by d.fy) from dpiit_fdi d, n where d.kind = 'country' and upper(d.name) = upper(n.dpiit)),
 'fdi_all', (select jsonb_object_agg(fy, usd_m) from dpiit_fdi where kind = 'annual' and name = 'Equity'),
 'auc', (select jsonb_build_object('total_cr', (r->>'AUC (INR Cr.)_Total')::numeric, 'equity_cr', (r->>'AUC (INR Cr.)_Equity')::numeric, 'loaded_at', loaded_at,
         'all_cr', (select (r->>'AUC (INR Cr.)_Total')::numeric from h where r->>'Country' = 'Total')) from h, n where upper(r->>'Country') = n.name),
 'odi_to', (select to_char(last, 'YYYY-MM') from m),
 'odi_12m', (select round(sum(total)) from o),
 'odi_prev12m', (select round(sum(a.total)) from a, m where a.month <= m.last - interval '12 months'),
 'odi_parts', (select jsonb_build_object('equity', round(sum(equity)), 'loan', round(sum(loan)), 'guarantee', round(sum(guarantee))) from o),
 'odi_months', (select jsonb_agg(jsonb_build_object('m', to_char(g.month, 'YYYY-MM'), 'usd_m', coalesce((select round(sum(total), 1) from a where a.month = g.month), 0)) order by g.month)
         from odi_monthly g, m where g.month > m.last - interval '24 months'),
 'odi_sectors', (select jsonb_agg(jsonb_build_object('s', activity, 'usd_m', u) order by u desc) from (select activity, round(sum(total)) u from o where activity is not null group by 1 order by 2 desc limit 6) t),
 'odi_top', (select jsonb_agg(jsonb_build_object('p', indian_party, 'usd_m', u) order by u desc) from (select indian_party, round(sum(total)) u from o where indian_party is not null and not coalesce(is_individual, false) group by 1 order by 2 desc limit 8) t))
$$;
revoke all on function public.country_page(text) from public;
grant execute on function public.country_page(text) to anon, authenticated;
