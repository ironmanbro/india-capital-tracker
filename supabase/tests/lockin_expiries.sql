-- Checks for 20270105_lockin_expiries. Persists nothing (ends with rollback).
begin;
do $$
begin
  -- month ends clamp, days cross a year and a leap day
  if public.lockin_end('2026-08-31', 6, 0) <> '2027-02-28' then raise exception 'month end'; end if;
  if public.lockin_end('2027-08-31', 6, 0) <> '2028-02-29' then raise exception 'leap month end'; end if;
  if public.lockin_end('2026-12-07', 0, 30) <> '2027-01-06' then raise exception '30 days'; end if;
  if public.lockin_end('2026-12-07', 0, 90) <> '2027-03-07' then raise exception '90 days'; end if;
  if public.lockin_end('2026-12-16', 18, 0) <> '2028-06-16' then raise exception '18 months'; end if;
  -- Christmas (Friday) and the weekend are skipped; a plain weekday is not
  if public.next_trading_day('2026-12-24') <> '2026-12-28' then raise exception 'holiday and weekend'; end if;
  if public.next_trading_day('2026-12-21') <> '2026-12-22' then raise exception 'plain weekday'; end if;
  -- a year with no holiday list gives no date, not a guess
  if public.next_trading_day('2031-03-03') is not null then raise exception 'guessed without holidays'; end if;
  -- every calculated date must still follow from its allotment date, and no stated date may be earlier than the rule
  if exists (select 1 from public.lockin_expiries where basis = 'calculated from rule' and expiry_date <> case
      when rule_ref like '%30 days%' then public.lockin_end(allotment_date, 0, 30) when rule_ref like '%90 days%' then public.lockin_end(allotment_date, 0, 90)
      when rule_ref like '%: 6 months%' then public.lockin_end(allotment_date, 6, 0) when rule_ref like '%18 months%' then public.lockin_end(allotment_date, 18, 0)
      when rule_ref like '%: 1 year%' then public.lockin_end(allotment_date, 12, 0) when rule_ref like '%3 years%' then public.lockin_end(allotment_date, 36, 0) end)
    then raise exception 'calculated date does not match its rule'; end if;
  if exists (select 1 from public.lockin_expiries where basis = 'stated in filing' and expiry_date < public.lockin_end(allotment_date, case when rule_ref like '%3 years%' then 36 else 18 end, 0))
    then raise exception 'stated date earlier than the rule'; end if;
end $$;
rollback;
