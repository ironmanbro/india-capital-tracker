-- When holders of recently listed companies may first sell: anchor investors, other pre-issue shareholders, promoters.
-- Rules: SEBI ICDR Regulations 2018 as last amended 21 Mar 2026, https://www.sebi.gov.in/sebi_data/attachdocs/mar-2026/1774592300989.pdf
--   Anchor: Schedule XIII Part A, half for 30 days and half for 90 days from allotment.
--   Others: Reg 17(1), 6 months from allotment. Not covered: employee stock-option shares, and shares held by VCFs, Category I/II AIFs
--   and FVCIs, which need only 6 months from the date they bought.
--   Promoters: Reg 16(1), minimum contribution 18 months and the rest 6 months; 3 years and 1 year when most of the fresh issue pays for capital expenditure.
create table if not exists public.lockin_expiries (
  company text not null,
  symbol text not null,
  listing_date date,
  allotment_date date not null,
  holder_group text not null,
  expiry_date date not null,          -- last locked day; shares can be sold from the next trading day
  shares bigint,                      -- empty when the filing gives no count
  pct_of_equity numeric(6,2),         -- of shares outstanding after the issue
  basis text not null check (basis in ('stated in filing', 'calculated from rule')),
  rule_ref text not null,
  source_url text not null,
  as_of date not null,                -- date of the prospectus
  note text,
  primary key (symbol, holder_group)
);
create index if not exists lockin_expiries_expiry_idx on public.lockin_expiries (expiry_date);
alter table public.lockin_expiries enable row level security;
revoke all on public.lockin_expiries from anon, authenticated;
grant select on public.lockin_expiries to anon, authenticated;
drop policy if exists lockin_read on public.lockin_expiries;
create policy lockin_read on public.lockin_expiries for select to anon, authenticated using (true);

-- Last locked day. Postgres clamps month ends: 31 Aug + 6 months = 28 Feb.
create or replace function public.lockin_end(allotted date, months int, days int) returns date
language sql immutable set search_path = '' as $$ select (allotted + make_interval(months => months, days => days))::date $$;

-- First weekday after a date that is not an NSE cash-market holiday. Empty when that year's holidays are not loaded yet.
create or replace function public.next_trading_day(after date) returns date
language sql stable set search_path = '' as $$
  select case when exists (select 1 from public.mkt_holidays where segment = 'CM' and extract(year from day) = extract(year from d.day)) then d.day end
  from (select g::date as day from generate_series(after + 1, after + 15, interval '1 day') g
        where extract(isodow from g) < 6 and not exists (select 1 from public.mkt_holidays h where h.segment = 'CM' and h.day = g::date)
        order by g limit 1) d
$$;

create or replace view public.lockin_calendar with (security_invoker = true) as
select *, public.next_trading_day(expiry_date) as first_trading_day from public.lockin_expiries;
grant select on public.lockin_calendar to anon, authenticated;

-- anchor = Anchor Investor Portion in the prospectus; after_issue = shares outstanding after the issue; capex = the 3-year / 1-year promoter rule applies.
-- mpc_* = minimum promoters' contribution, with the end date printed in the prospectus.
with f(symbol, company, allotted, listed, as_of, anchor, after_issue, others, promoters, capex, mpc_shares, mpc_pct, mpc_end, url) as (values
  ('CRYSTALCP','Crystal Crop Protection Limited',date '2026-11-23',date '2026-11-26',date '2026-11-20',4998708::bigint,163177583::bigint,true,true,false,32637149::bigint,20.00,date '2028-05-25','https://www.crystalcropprotection.com/Prospectus.pdf'),
  ('MAHACOAL','Mahanadi Coalfields Limited','2026-11-25','2026-11-27','2026-11-23',168768255,6618363000,false,true,false,1324000000,20.00,'2028-06-04','https://www.sebi.gov.in/filings/public-issues/nov-2026/mahanadi-coalfields-ltd-prospectus_105841.html'),
  ('FOODLINK','Foodlink F&B Holdings (India) Limited','2026-12-01','2026-12-03','2026-11-30',8499483,62350956,true,true,true,12518400,20.00,'2029-12-02','https://www.sebi.gov.in/filings/public-issues/nov-2026/foodlink-fandb-holdings-india-limited-prospectus_85365.html'),
  ('SWARA','Swara Baby Products Limited','2026-12-07','2026-12-09','2026-12-05',21587837,284836438,true,true,true,57868198,20.30,'2029-12-10','https://www.swarababy.com/wp-content/uploads/2026/12/Dream-Prospectus-Filing-Version.pdf'),
  ('MONOMARK','Monomark Engineering (India) Limited','2026-12-07','2026-12-09','2026-12-05',8090100,96041200,true,true,false,19208240,20.00,'2028-06-10','https://www.monomark.co.in/wp-content/uploads/2026/12/Prospectus.pdf'),
  ('INTEGRIS','Integris Medtech Limited','2026-12-09','2026-12-11','2026-11-28',null,null,true,true,false,null,null,null,'https://integrismedtech.com/wp-content/uploads/2026/11/Integris-Medtech-Limited-RHP.pdf'),
  ('MILEGEARS','Milestone Gears Limited','2026-12-11','2026-12-15','2026-12-01',null,null,true,true,true,null,null,null,'https://milestonegroup.co.in/wp-content/uploads/2026/12/Aradhna-RHP-Filing-Version-Signed.pdf'),
  ('VERITASFIN','Veritas Finance Limited','2026-12-14','2026-12-16','2026-12-11',10115997,156925234,true,false,false,null,null,null,'https://www.veritasfin.in/Project%20Phoenix%20-%20Prospectus%20(filing)(signed).pdf'),
  ('ATOMBERG','Atomberg Technologies Limited','2026-12-16','2026-12-18','2026-12-15',46961517,548723634,true,true,false,109971862,20.00,'2028-06-16','https://d74tclfpyuttu.cloudfront.net/investor-relations/Atomberg%20Technologies%20Limited-%20Prospectus.pdf'),
  ('SILLVERTON','Sillverton Industries Limited','2026-12-21','2026-12-23','2026-12-21',17708332,280982145,true,true,true,62270000,22.16,'2029-12-23','https://sillvertonindustries.com/assets/downloads/prospectus/Sillverton-Industries-Limited-Prospectus.pdf'),
  ('ANJALILAB','Anjali Labtech Limited','2026-12-23','2026-12-28','2026-12-22',6122447,167161410,true,true,true,33432400,20.00,'2029-12-24','https://anjalilabtech.com/wp-content/uploads/2026/12/Anjali-LabTech-Limited-Prospectus.pdf')
), g as (
  select f.*, 'Anchor investors, first half' as holder_group, public.lockin_end(allotted, 0, 30) as ends, anchor / 2 as n, null::numeric as pct,
         'calculated from rule' as basis, 'SEBI ICDR Schedule XIII Part A: 50% for 30 days from allotment' as rule, true as is_anchor from f
  union all
  select f.*, 'Anchor investors, second half', public.lockin_end(allotted, 0, 90), anchor / 2, null, 'calculated from rule', 'SEBI ICDR Schedule XIII Part A: 50% for 90 days from allotment', true from f
  union all
  select f.*, 'Pre-issue shareholders other than promoters', public.lockin_end(allotted, 6, 0), null, null, 'calculated from rule', 'SEBI ICDR Reg 17(1): 6 months from allotment', false from f where others
  union all
  select f.*, 'Promoters, holding above the minimum', public.lockin_end(allotted, case when capex then 12 else 6 end, 0), null, null, 'calculated from rule',
         'SEBI ICDR Reg 16(1)(b): ' || case when capex then '1 year' else '6 months' end || ' from allotment', false from f where promoters
  union all
  select f.*, 'Promoters, minimum contribution', coalesce(mpc_end, public.lockin_end(allotted, case when capex then 36 else 18 end, 0)), mpc_shares, mpc_pct,
         case when mpc_end is null then 'calculated from rule' else 'stated in filing' end,
         'SEBI ICDR Reg 16(1)(a): ' || case when capex then '3 years' else '18 months' end || ' from allotment', false from f where promoters
)
insert into public.lockin_expiries (company, symbol, listing_date, allotment_date, holder_group, expiry_date, shares, pct_of_equity, basis, rule_ref, source_url, as_of, note)
select company, symbol, listed, allotted, holder_group, ends, n, coalesce(pct, round(100.0 * n / after_issue, 2)), basis, rule, url, as_of,
  'Allotment and listing dates are the prospectus''s indicative dates.'
  || case when is_anchor and n is not null then ' Shares are half of the ' || trim(to_char(anchor, '999,999,999,999')) || ' in the anchor portion' || case when anchor % 2 = 1 then ', rounded down' else '' end || ', subject to final allotment.'
          when is_anchor or (holder_group = 'Promoters, minimum contribution' and n is null) then ' The red herring prospectus gives no share count.'
          when holder_group = 'Pre-issue shareholders other than promoters' then ' Employee stock-option shares and some venture and alternative funds can be free earlier.'
          else '' end
from g
on conflict (symbol, holder_group) do nothing;
