-- Applied to the live project on 23 December 2026.
-- 1. Exchange deals name no country. Where the client's exact name is on SEBI's FPI register under one country only, keep that country
--    as the fund's jurisdiction. It is where the fund is registered, not its owner's home, so investor_country is left alone.
-- 2. The country briefing's "Indian investment going there" covers the latest 12 months RBI has published, not 365 days back from today
--    (RBI publishes about 7 weeks late, so that window held only 10 or 11 months).

create or replace function public.fill_fund_jurisdiction() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update events s set origin_jurisdiction = r.country
  from (select norm_name(name) k, min(country) country from fpi_registry where country is not null group by 1 having count(distinct country) = 1) r
  where s.source like 'nse%' and s.investor_country is null and s.origin_jurisdiction is null
    and r.k <> '' and r.k = norm_name(s.investor) and r.country not ilike 'india%';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.fill_fund_jurisdiction() from public, anon, authenticated;
select public.fill_fund_jurisdiction();
select cron.schedule('fill-fund-jurisdiction', '25 * * * *', 'select public.fill_fund_jurisdiction()');

create or replace function public.country_brief(c text)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
with n as (select upper(case c when 'United States' then 'UNITED STATES OF AMERICA' when 'UAE' then 'UNITED ARAB EMIRATES' when 'UK' then 'UNITED KINGDOM' else c end) as name),
 f as (select r.* from fpi_registry r, n where upper(r.country) in (upper(c), n.name)),
 o as (select d.* from odi_deals d, n where upper(d.country) = n.name and d.month > (select max(month) from odi_monthly) - interval '12 months')
select jsonb_build_object(
 'fpis', (select count(*) from f),
 'cat', (select jsonb_object_agg(coalesce(category,'?'), n) from (select category, count(*) n from f group by 1) t),
 'types', (select jsonb_agg(jsonb_build_object('t', sub_category, 'n', n) order by n desc) from (select sub_category, count(*) n from f where sub_category is not null group by 1 order by 2 desc limit 6) t),
 'new_12m', (select count(*) from f where registered_on >= current_date - 365),
 'expiring_90', (select count(*) from f where status='Registered' and valid_upto between current_date and current_date + 90),
 'odi_12m', (select round(sum(total)) from o),
 'odi_top', (select jsonb_agg(jsonb_build_object('p', indian_party, 'usd_m', u) order by u desc) from (select indian_party, round(sum(total)) u from o where indian_party is not null group by 1 order by 2 desc limit 5) t)
) $function$;
