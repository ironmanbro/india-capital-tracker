-- rule_news read every news row of the last 120 days, which passed the 3 second limit for visitors when the data was not in memory.
-- The title test must stay the same text as in the view rule_news (20261227), or the index is not used.
create index if not exists events_rule_news_idx on public.events (published_at desc)
where source = 'news' and duplicate_of is null
  and title ~* '\m(fpis?|foreign portfolio|foreign investors?|fvcis?|custodians?|fdi|foreign direct|nris?|ocis?|ddps?|non-?residents?|p-notes?)\M';
