-- Serves the Home page's stories query: ORDER BY published_at DESC NULLS LAST, id over the non-duplicate story types.
-- Same predicate as events_stories_idx, so the planner can read rows already in order and stop at the page limit
-- instead of sorting every story first (that sort was hitting the 3 s public statement timeout).
-- Result: the heaviest page (offset 2000, all columns) runs in about 110 ms.
-- Rollback: drop index if exists public.events_stories_sort_idx;
create index if not exists events_stories_sort_idx
  on public.events (published_at desc nulls last, id)
  where duplicate_of is null
    and event_type = any (array['entry','exit','fund_launch','relocation','outbound','regulation']);
analyze public.events;
