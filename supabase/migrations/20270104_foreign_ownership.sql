-- Foreign ownership of each listed company per quarter, one column per line of the shareholding-pattern filing.
-- Holds category subtotals; `shareholdings` holds only named holders of 1% or more, which cannot be added up to a total.
-- Starts empty: NSE's terms prohibit automated collection and storage without written permission.
create table if not exists public.foreign_ownership (
  symbol text not null,
  company text not null,
  quarter_end date not null check (quarter_end = (date_trunc('quarter', quarter_end) + interval '3 months - 1 day')::date),
  fpi_cat1_pct numeric check (fpi_cat1_pct between 0 and 100),
  fpi_cat2_pct numeric check (fpi_cat2_pct between 0 and 100),
  fpi_pct numeric generated always as (fpi_cat1_pct + fpi_cat2_pct) stored check (fpi_pct <= 100.01),
  fdi_pct numeric check (fdi_pct between 0 and 100),
  fvci_pct numeric check (fvci_pct between 0 and 100),
  foreign_swf_pct numeric check (foreign_swf_pct between 0 and 100),
  overseas_depositories_pct numeric check (overseas_depositories_pct between 0 and 100),
  other_foreign_inst_pct numeric check (other_foreign_inst_pct between 0 and 100),
  foreign_companies_pct numeric check (foreign_companies_pct between 0 and 100),
  foreign_nationals_pct numeric check (foreign_nationals_pct between 0 and 100),
  nri_pct numeric check (nri_pct between 0 and 100),
  foreign_promoter_pct numeric check (foreign_promoter_pct between 0 and 100),
  total_shares numeric check (total_shares > 0),
  source_url text not null check (source_url ~ '^https://'),
  added_at timestamptz not null default now(),
  primary key (symbol, quarter_end)
);
comment on column public.foreign_ownership.fpi_pct is 'Total foreign portfolio holding: Category I plus Category II only. Empty if either is missing. No other foreign category is included.';
alter table public.foreign_ownership enable row level security;
drop policy if exists "foreign_ownership is public" on public.foreign_ownership;
create policy "foreign_ownership is public" on public.foreign_ownership for select to anon, authenticated using (true);
revoke all on public.foreign_ownership from anon, authenticated;
grant select on public.foreign_ownership to anon, authenticated;

-- Quarter-on-quarter moves in fpi_pct, in percentage points. Sort by change_pp either way for the biggest rises and falls.
-- A pair is left out when it may not be a real trade: the quarters are not next to each other, the share count changed
-- by more than 2% (split, bonus, merger, new issue) or is unknown, or half or more of the move was mirrored in another foreign category.
create or replace view public.foreign_ownership_moves with (security_invoker = true) as
with p as (
  select *, coalesce(fdi_pct, 0) + coalesce(fvci_pct, 0) + coalesce(foreign_swf_pct, 0) + coalesce(overseas_depositories_pct, 0)
      + coalesce(other_foreign_inst_pct, 0) + coalesce(foreign_companies_pct, 0) + coalesce(foreign_nationals_pct, 0)
      + coalesce(nri_pct, 0) + coalesce(foreign_promoter_pct, 0) as other_foreign  -- used only to spot reclassification
  from public.foreign_ownership)
select b.symbol, b.company, a.quarter_end as previous_quarter, b.quarter_end, a.fpi_pct as previous_fpi_pct, b.fpi_pct,
  b.fpi_pct - a.fpi_pct as change_pp, a.source_url as previous_source_url, b.source_url
from p b join p a on a.symbol = b.symbol
  and a.quarter_end = (date_trunc('quarter', b.quarter_end) - interval '1 day')::date
where b.fpi_pct <> a.fpi_pct
  and abs(b.total_shares / a.total_shares - 1) <= 0.02
  and (b.other_foreign - a.other_foreign) * sign(a.fpi_pct - b.fpi_pct) < abs(b.fpi_pct - a.fpi_pct) / 2;
revoke all on public.foreign_ownership_moves from anon, authenticated;
grant select on public.foreign_ownership_moves to anon, authenticated;
