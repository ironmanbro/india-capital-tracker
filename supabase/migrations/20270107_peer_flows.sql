-- Net foreign buying of shares in other emerging markets, monthly, beside India's (fpi_monthly, equity).
-- Read on 23 Dec 2026. Korea and Brazil come from each central bank's balance of payments, published in US$ million, so nothing is converted; both banks revise recent months.
-- Reuse: Korea, "no restriction" (https://www.data.go.kr/data/15059631/openapi.do); Brazil, Open Database License, credit the bank (https://dadosabertos.bcb.gov.br/dataset/22930-sgs).
-- Not loaded: Taiwan (exchange terms forbid automated downloads and reuse without consent; the regulator's site refuses, and its open data set 104035 holds only Mar-May 2026),
-- Korea's FSS (no commercial use) and KRX (non-commercial only), Thailand's, Indonesia's and Malaysia's exchanges and the Philippine central bank (automated access refused).
create table if not exists public.peer_flows (
  country text not null,
  period_end date not null,
  frequency text not null default 'monthly' check (frequency in ('daily', 'monthly')),
  net_local numeric not null,          -- millions of `currency`
  currency text not null,              -- the currency the source publishes in
  net_usd_m numeric not null,
  fx_rate numeric not null check (fx_rate > 0),   -- units of `currency` per US$
  fx_source text not null,
  definition text not null,
  source_url text not null,
  fetched_at timestamptz not null default now(),
  primary key (country, period_end, frequency));
alter table public.peer_flows enable row level security;
create policy peer_flows_read on public.peer_flows for select to anon, authenticated using (true);
revoke all on public.peer_flows from anon, authenticated;
grant select on public.peer_flows to anon, authenticated;

insert into public.peer_flows (country, period_end, frequency, net_local, currency, net_usd_m, fx_rate, fx_source, definition, source_url)
select 'South Korea', key::date, 'monthly', value::numeric, 'USD', value::numeric, 1, 'Published in US dollars by the source; no conversion',
  'Balance of payments: net purchases of Korean equity securities by non-residents, all channels (Bank of Korea table 301Y013, item BOPF22100000)',
  'https://ecos.bok.or.kr/api/'
from jsonb_each_text('{"2019-01-31":4343.2,"2019-02-28":1734.0,"2019-03-31":480.1,"2019-04-30":2280.8,"2019-05-31":-2308.7,"2019-06-30":419.5,"2019-07-31":1803.4,"2019-08-31":-1983.0,"2019-09-30":-627.4,
"2019-10-31":-597.6,"2019-11-30":-2554.8,"2019-12-31":-2216.2,"2020-01-31":1364.0,"2020-02-29":-2985.8,"2020-03-31":-10633.1,"2020-04-30":-3136.5,"2020-05-31":-2763.0,"2020-06-30":147.8,
"2020-07-31":1312.5,"2020-08-31":-235.5,"2020-09-30":-2292.5,"2020-10-31":1538.3,"2020-11-30":5988.8,"2020-12-31":-4042.9,"2021-01-31":-1801.8,"2021-02-28":-3196.1,"2021-03-31":-1492.0,
"2021-04-30":759.8,"2021-05-31":-8362.4,"2021-06-30":505.3,"2021-07-31":-2109.8,"2021-08-31":-4545.0,"2021-09-30":2415.4,"2021-10-31":-2355.2,"2021-11-30":2052.7,"2021-12-31":3172.5,
"2022-01-31":1566.4,"2022-02-28":-1597.5,"2022-03-31":-3664.4,"2022-04-30":-3283.3,"2022-05-31":-1019.4,"2022-06-30":-3117.7,"2022-07-31":-161.7,"2022-08-31":2953.2,"2022-09-30":-1525.3,
"2022-10-31":2311.7,"2022-11-30":2242.0,"2022-12-31":199.8,"2023-01-31":5544.6,"2023-02-28":1476.9,"2023-03-31":-1230.0,"2023-04-30":1322.1,"2023-05-31":2171.9,"2023-06-30":-64.6,
"2023-07-31":814.1,"2023-08-31":-609.7,"2023-09-30":-1001.6,"2023-10-31":-2440.9,"2023-11-30":3073.5,"2023-12-31":2653.9,"2024-01-31":2664.1,"2024-02-29":5581.3,"2024-03-31":3967.7,
"2024-04-30":2051.8,"2024-05-31":870.8,"2024-06-30":2157.0,"2024-07-31":1975.7,"2024-08-31":-1540.0,"2024-09-30":-5429.3,"2024-10-31":-3216.4,"2024-11-30":-3269.8,"2024-12-31":-3427.1,
"2025-01-31":-265.6,"2025-02-28":-1835.9,"2025-03-31":-1272.6,"2025-04-30":-9175.3,"2025-05-31":2400.2,"2025-06-30":2537.7,"2025-07-31":3438.7,"2025-08-31":166.6,"2025-09-30":4110.0,
"2025-10-31":2929.2,"2025-11-30":-9201.1,"2025-12-31":413.9,"2026-01-31":219.8,"2026-02-28":-13267.6,"2026-03-31":-29326.9,"2026-04-30":-1241.9,"2026-05-31":-31051.2,"2026-06-30":-31612.3,
"2026-07-31":5982.0,"2026-08-31":-468.4,"2026-09-30":-13735.0,
"2026-10-31":-18851.0}'::jsonb)
on conflict do nothing;

insert into public.peer_flows (country, period_end, frequency, net_local, currency, net_usd_m, fx_rate, fx_source, definition, source_url)
select 'Brazil', key::date, 'monthly', value::numeric, 'USD', value::numeric, 1, 'Published in US dollars by the source; no conversion',
  'Balance of payments: net portfolio investment by non-residents in shares traded in Brazil, all channels, without investment funds (Banco Central do Brasil series 22930)',
  'https://dadosabertos.bcb.gov.br/dataset/22930-sgs'
from jsonb_each_text('{"2019-01-31":2969.6,"2019-02-28":-2304.8,"2019-03-31":-1875.3,"2019-04-30":-513.7,"2019-05-31":-2865.2,"2019-06-30":1059.9,"2019-07-31":4149.7,"2019-08-31":-3457.3,"2019-09-30":-650.7,
"2019-10-31":-1877.5,"2019-11-30":270.8,"2019-12-31":-547.6,"2020-01-31":-4463.4,"2020-02-29":-4383.6,"2020-03-31":-7444.3,"2020-04-30":-2558.2,"2020-05-31":-1704.2,"2020-06-30":193.4,
"2020-07-31":329.7,"2020-08-31":357.1,"2020-09-30":37.2,"2020-10-31":2651.2,"2020-11-30":6069.9,"2020-12-31":3683.1,"2021-01-31":4658.8,"2021-02-28":570.3,"2021-03-31":-3149.9,
"2021-04-30":2011.2,"2021-05-31":2648.8,"2021-06-30":3045.6,"2021-07-31":-1597.4,"2021-08-31":462.3,"2021-09-30":-1254.8,"2021-10-31":796.2,"2021-11-30":33.8,"2021-12-31":-987.1,
"2022-01-31":3653.2,"2022-02-28":5034.0,"2022-03-31":1735.6,"2022-04-30":419.7,"2022-05-31":-3053.5,"2022-06-30":1547.4,"2022-07-31":-1232.3,"2022-08-31":-307.0,"2022-09-30":-4005.1,
"2022-10-31":2816.0,"2022-11-30":2222.0,"2022-12-31":1257.1,"2023-01-31":2402.2,"2023-02-28":206.3,"2023-03-31":-3322.2,"2023-04-30":1374.6,"2023-05-31":-815.8,"2023-06-30":337.7,
"2023-07-31":1218.6,"2023-08-31":-2222.2,"2023-09-30":-480.5,"2023-10-31":1160.1,"2023-11-30":1768.5,"2023-12-31":557.7,"2024-01-31":-1355.2,"2024-02-29":-2257.0,"2024-03-31":-3420.0,
"2024-04-30":-1250.0,"2024-05-31":-1167.3,"2024-06-30":-1536.9,"2024-07-31":1485.1,"2024-08-31":619.7,"2024-09-30":-1683.0,"2024-10-31":395.4,"2024-11-30":-1062.0,"2024-12-31":-3083.0,
"2025-01-31":1843.1,"2025-02-28":803.9,"2025-03-31":-2709.5,"2025-04-30":-806.8,"2025-05-31":1880.0,"2025-06-30":-1492.2,"2025-07-31":-978.8,"2025-08-31":-160.2,"2025-09-30":-987.2,
"2025-10-31":598.1,"2025-11-30":-669.3,"2025-12-31":-1847.0,"2026-01-31":3752.9,"2026-02-28":3132.2,"2026-03-31":138.5,"2026-04-30":984.3,"2026-05-31":-2651.4,"2026-06-30":-2793.7,
"2026-07-31":1688.9,"2026-08-31":-5559.0,"2026-09-30":-2110.8,"2026-10-31":3303.2,
"2026-11-30":-2711.2}'::jsonb)
on conflict do nothing;

-- India beside the others, one row per country and finished month. A month a country has not published yet has no row: compare only countries present in that month.
-- Definitions differ: India counts registered foreign portfolio investors only (exchange plus primary market, as reported to NSDL);
-- Korea and Brazil count every non-resident on the balance-of-payments basis. None is an exchange-only figure.
create or replace view public.peer_flows_compare with (security_invoker = true) as
with fx as (select date_trunc('month', day)::date as month, avg(rate) as rate from fx_ref where ccy = 'USD' group by 1
  having date_trunc('month', min(day)) < (select date_trunc('month', max(day)) from fx_ref where ccy = 'USD'))   -- FBIL runs about a week behind: wait for the whole month
select 'India'::text as country, (m.month + interval '1 month - 1 day')::date as period_end, m.net_cr * 10 as net_local, 'INR'::text as currency,
  round(m.net_cr * 10 / fx.rate, 1) as net_usd_m, round(fx.rate, 4) as fx_rate, 'Average of the month''s daily FBIL reference rates (fx_ref)'::text as fx_source,
  'Net equity investment by registered foreign portfolio investors, exchange plus primary market (NSDL)'::text as definition,
  'https://www.fpi.nsdl.co.in/web/Reports/Yearwise.aspx?RptType=6'::text as source_url
from fpi_monthly m join fx using (month)
where m.segment = 'Equity' and m.month >= '2019-01-01'
union all
select country, period_end, net_local, currency, net_usd_m, fx_rate, fx_source, definition, source_url from peer_flows where frequency = 'monthly';
revoke all on public.peer_flows_compare from anon, authenticated;
grant select on public.peer_flows_compare to anon, authenticated;
