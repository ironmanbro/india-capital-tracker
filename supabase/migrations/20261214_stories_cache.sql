-- Speed: public.stories ran two lookups per story (about 650 ms a page, warm). The site asks for several pages at once, so on a
-- busy database they passed the 3 s public statement timeout (73 of 1,458 requests in one day returned 500) and the page retried.
-- Now the result is stored and refreshed every 5 minutes; reading a page takes about 1 ms.
-- To change the story columns or rules later: edit stories_live, then drop and recreate stories_cache and stories.
-- Applied to the live project on 2026-12-11 (refresh checked by hand once; cron job 'refresh-stories-cache').
-- Rollback: supabase/rollback/20261214_stories_cache_down.sql
alter view public.stories rename to stories_live;
create materialized view public.stories_cache as select * from public.stories_live;
create unique index stories_cache_id on public.stories_cache (id);   -- required by "refresh ... concurrently"
create index stories_cache_sort on public.stories_cache (published_at desc nulls last, id);
create view public.stories as select * from public.stories_cache;
revoke all on public.stories_cache, public.stories from anon, authenticated;
grant select on public.stories to anon, authenticated;
revoke all on public.stories_live from anon, authenticated;   -- the old slow view is for the refresh job and story_counts only
select cron.schedule('refresh-stories-cache', '*/5 * * * *', 'refresh materialized view concurrently public.stories_cache');
