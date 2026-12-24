-- Headlines about foreign money coming into or leaving Indian markets, for the "Why" box on the Flows page.
-- The news collector files them as 'irrelevant' (no named investor), so public.stories leaves them out.
-- This view only narrows them down; site/why.js reads the direction and drops rule stories, forecasts and other countries.
create or replace view public.flow_news as
select id, title, url, source_name, published_at
from public.events
where source = 'news' and duplicate_of is null and published_at is not null
  and title ~* '\m(fpis?|fiis?|foreign (portfolio |institutional )?(investors?|funds?|money))\M'
  and title ~* '\m(sell(s|ing|ers?)?|sold|dump(s|ed)?|offload(s|ed)?|outflows?|pull(s|ed)? out|withdr[ae]w\w*|exit(s|ed)?|exodus|buy(s|ing|ers?)?|bought|pump(s|ed)?|inflows?|pour(s|ed)?|invest(s|ed)?|return(s|ed)?)\M';

-- Without this a month's headlines take over 2 seconds to find.
create index if not exists events_flow_news_idx on public.events (published_at desc)
where source = 'news' and duplicate_of is null and published_at is not null
  and title ~* '\m(fpis?|fiis?|foreign (portfolio |institutional )?(investors?|funds?|money))\M';

revoke all on public.flow_news from anon, authenticated;
grant select on public.flow_news to anon, authenticated;
notify pgrst, 'reload schema';
