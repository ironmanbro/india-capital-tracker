-- Undo 20261211_research_brief.sql. Deletes all saved briefs and requests.
drop function if exists public.research_queue();
drop function if exists public.apply_brief(bigint, jsonb);
drop function if exists public.fail_brief(bigint, text);
drop table if exists public.investor_briefs;
drop table if exists public.research_requests;
