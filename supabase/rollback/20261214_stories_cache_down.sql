-- Back to the live view.
begin;
select cron.unschedule('refresh-stories-cache');
drop view public.stories;
drop materialized view public.stories_cache;
alter view public.stories_live rename to stories;
commit;
