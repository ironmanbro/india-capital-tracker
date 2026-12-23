drop view if exists public.lockin_calendar;
drop table if exists public.lockin_expiries;
drop function if exists public.next_trading_day(date);
drop function if exists public.lockin_end(date, int, int);
