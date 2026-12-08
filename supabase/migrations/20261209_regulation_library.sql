-- Regulation library: adds the reg_* columns on events and updates stories, review_queue and apply_review.
-- To be applied via the Supabase API after owner approval.

begin;
set local lock_timeout = '5s';

alter table public.events
  add column if not exists reg_status text not null default 'unknown',
  add column if not exists topics text[] not null default '{}',
  add column if not exists verified_on date,
  add column if not exists reg_number text,
  add column if not exists supersedes_hint text[] not null default '{}';

-- events.status is the existing workflow state and is left alone; the lifecycle lives in reg_status.
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.events'::regclass and conname = 'events_reg_status_check') then
    alter table public.events add constraint events_reg_status_check
      check (reg_status in ('unknown','current','amended','superseded'));
  end if;
end $$;

-- Same definition as live, new columns appended; regulation rows bypass the nse amount filter and keep their OWN
-- source_name, url and title (a better-ranked news duplicate must not replace a regulator's document link).
-- The lock_timeout stays in force until commit, because the view swap needs an ACCESS EXCLUSIVE lock.
-- CREATE OR REPLACE keeps owner, grants and options.
create or replace view public.stories as
 SELECT e.id,
    e.source,
    CASE WHEN e.event_type = 'regulation' THEN e.source_name ELSE COALESCE(b.source_name, e.source_name) END AS source_name,
    CASE WHEN e.event_type = 'regulation' THEN e.url ELSE COALESCE(b.url, e.url) END AS url,
    CASE WHEN e.event_type = 'regulation' THEN e.title ELSE COALESCE(b.title, e.title) END AS title,
    e.summary,
    e.published_at,
    e.fetched_at,
    e.event_type,
    e.investor,
    e.investor_type,
    e.investor_country,
    e.origin_jurisdiction,
    e.target,
    e.amount_usd_m,
    e.amount_text,
    e.priority,
    e.classifier,
    e.status,
    NULL::text AS notes,
    (( SELECT count(*) AS count
           FROM events d
          WHERE d.duplicate_of = e.id))::integer + 1 AS reports,
    COALESCE(e.event_types, ARRAY[e.event_type]) AS event_types,
    COALESCE(e.parties,
        CASE
            WHEN NULLIF(e.investor, ''::text) IS NOT NULL THEN jsonb_build_array(jsonb_build_object('name', e.investor, 'role',
            CASE e.event_type
                WHEN 'exit'::text THEN 'seller'::text
                WHEN 'entry'::text THEN 'investor'::text
                ELSE 'fund'::text
            END, 'type', e.investor_type))
            ELSE NULL::jsonb
        END) AS parties,
    e.deal_stage,
    e.flow_kind,
    e.region,
    e.regulator,
    e.instruments,
    e.doc_type,
    e.issued_on,
    e.effective_on,
    e.reg_doc_id,
    r.url AS reg_doc_url,
    r.title AS reg_doc_title,
    e.reg_status,
    e.topics,
    e.verified_on,
    e.reg_number,
    e.supersedes_hint
   FROM events e
     LEFT JOIN LATERAL ( SELECT d.source_name,
            d.url,
            d.title
           FROM events d
          WHERE d.duplicate_of = e.id AND d.url IS NOT NULL AND source_rank(d.source_name) < source_rank(e.source_name)
          ORDER BY (source_rank(d.source_name)), d.published_at
         LIMIT 1) b ON true
     LEFT JOIN events r ON r.id = e.reg_doc_id
  WHERE e.duplicate_of IS NULL AND (e.event_type = ANY (ARRAY['entry'::text, 'exit'::text, 'fund_launch'::text, 'relocation'::text, 'outbound'::text, 'regulation'::text])) AND ((e.source <> ALL (ARRAY['news'::text, 'sebi'::text, 'rbi'::text, 'ifsca'::text, 'fiu'::text, 'cbdt'::text, 'nsdl'::text, 'cdsl'::text, 'nse'::text, 'bse'::text, 'dpiit'::text])) OR e.classifier = 'review'::text) AND (e.source !~~ 'nse%'::text OR e.event_type = 'regulation'::text OR COALESCE(e.amount_usd_m, 0::numeric) >= 2.84);

CREATE OR REPLACE FUNCTION public.review_queue(p_limit integer DEFAULT 80)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  -- Fresh news first; the old-history recheck backlog only fills what is left of each batch.
  with q as (
    select * from events
    where source in ('news','sebi','rbi','ifsca','fiu','cbdt','nsdl','cdsl','nse','bse','dpiit') and classifier = 'rules'
      and (coalesce(published_at, fetched_at) >= now() - interval '10 days' or event_type <> 'irrelevant')
  ), b as (
    select * from q
    order by (event_type = 'recheck'), (coalesce(published_at, fetched_at) < now() - interval '7 days'), coalesce(published_at, fetched_at) desc
    limit p_limit
  )
  select jsonb_build_object(
    'pending', coalesce((
      select jsonb_agg(p order by p.seen) from (
        select id, coalesce(published_at, fetched_at) as seen, title,
               nullif(trim(replace(left(coalesce(summary, ''), 300), '&nbsp;', ' ')), '') as summary,
               source_name, source, region, event_type as rules_guess,
               reg_number, supersedes_hint
        from b) p), '[]'::jsonb),
    'pending_total', (select count(*) from q),
    -- Reviewed stories within 7 days of any item in this batch, for duplicate matching.
    'recent_stories', coalesce((
      select jsonb_agg(s order by s.seen) from (
        select e.id, coalesce(e.published_at, e.fetched_at) as seen, e.event_type, e.title
        from events e
        where e.duplicate_of is null and e.classifier <> 'rules'
          and e.event_type in ('entry','exit','fund_launch','relocation','outbound','regulation')
          and exists (select 1 from b where abs(extract(epoch from
                coalesce(e.published_at, e.fetched_at) - coalesce(b.published_at, b.fetched_at))) <= 7 * 86400)
        order by coalesce(e.published_at, e.fetched_at) desc
        limit 300) s), '[]'::jsonb)
  );
$function$;

CREATE OR REPLACE FUNCTION public.apply_review(p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  it jsonb; v_id bigint; v_types text[]; v_type text; v_root bigint; v_rel boolean;
  n_kept int := 0; n_dropped int := 0; n_dup int := 0;
  v_started timestamptz := clock_timestamp();
begin
  for it in select * from jsonb_array_elements(p_items) loop
    v_id := (it->>'id')::bigint;
    v_rel := coalesce((it->>'relevant')::boolean, false);
    select array_agg(distinct t order by t) into v_types
      from jsonb_array_elements_text(coalesce(it->'event_types', jsonb_build_array(it->>'event_type'))) t
      where t in ('entry','exit','fund_launch','relocation','outbound','regulation');
    if not v_rel then v_types := null; end if;
    -- The primary category is the strongest lead among them.
    v_type := case when v_types is null then 'irrelevant'
                   when 'regulation' = any(v_types) then 'regulation'
                   when 'relocation' = any(v_types) then 'relocation'
                   when 'fund_launch' = any(v_types) then 'fund_launch'
                   when 'entry' = any(v_types) then 'entry'
                   when 'exit' = any(v_types) then 'exit' else 'outbound' end;
    v_root := null;
    if v_type <> 'irrelevant' and nullif(it->>'same_as', '') is not null then
      select coalesce(duplicate_of, id) into v_root from events
        where id = (it->>'same_as')::bigint and id <> v_id;
    end if;

    update events set
      event_type = v_type,
      event_types = v_types,
      parties = case when v_type in ('irrelevant','regulation') then null else it->'parties' end,
      priority = case v_type when 'relocation' then 5 when 'fund_launch' then 4
                             when 'entry' then 3 when 'regulation' then 3 when 'exit' then 2 when 'outbound' then 2 else 0 end,
      investor = case when v_type in ('irrelevant','regulation') then null
                      else coalesce(nullif(it->>'investor', ''), it->'parties'->0->>'name') end,
      investor_type = nullif(it->>'investor_type', ''),
      investor_country = nullif(it->>'investor_country', ''),
      target = nullif(it->>'target', ''),
      amount_usd_m = nullif(it->>'amount_usd_m', '')::numeric,
      origin_jurisdiction = nullif(it->>'origin_jurisdiction', ''),
      summary = coalesce(nullif(it->>'summary', ''), summary),
      regulator = coalesce(nullif(it->>'regulator', ''), regulator),
      instruments = coalesce((select array_agg(x) from jsonb_array_elements_text(case when jsonb_typeof(it->'instruments') = 'array' then it->'instruments' else '[]' end) x
                              where x in ('FPI','FDI','FVCI','ODI','GIFT City')), instruments),
      doc_type = coalesce(nullif(it->>'doc_type', ''), doc_type),
      issued_on = coalesce(nullif(it->>'issued_on', '')::date, issued_on),
      effective_on = nullif(it->>'effective_on', '')::date,
      reg_doc_id = case when v_type = 'irrelevant' then null
                        else (select id from events where id = nullif(it->>'reg_doc_id', '')::bigint and event_type = 'regulation') end,
      -- Regulation library fields; the scraped reg_number wins, review only fills a blank; a review never marks a rule 'current' (that needs verification), verified_on is never set here.
      reg_status = case when v_type <> 'regulation' then reg_status
                        when it->>'reg_status' = 'current' then 'unknown'
                        when it->>'reg_status' in ('unknown','amended','superseded') then it->>'reg_status'
                        else reg_status end,
      topics = case when v_type = 'regulation' and jsonb_typeof(it->'topics') = 'array'
                    then coalesce((select array_agg(distinct x) from jsonb_array_elements_text(it->'topics') x
                                  where x in ('Registration','KYC/AML','Investment limits','Debt routes','FEMA','Tax','Custody & settlement','Derivatives & P-notes','Disclosure','GIFT City','Reporting','Other')), '{}')
                    else topics end,
      reg_number = case when v_type = 'regulation' then coalesce(reg_number, nullif(it->>'reg_number', '')) else reg_number end,
      classifier = 'review',
      duplicate_of = v_root,
      dedup_checked = true,
      dedup_by = 'review'
    where id = v_id and source in ('news','sebi','rbi','ifsca','fiu','cbdt','nsdl','cdsl','nse','bse','dpiit');

    if v_root is not null then
      update events set duplicate_of = v_root where duplicate_of = v_id;
    elsif v_type = 'irrelevant' then
      update events set duplicate_of = null, dedup_checked = false where duplicate_of = v_id;
    end if;

    if v_type = 'irrelevant' then n_dropped := n_dropped + 1;
    elsif v_root is not null then n_dup := n_dup + 1;
    else n_kept := n_kept + 1; end if;
  end loop;

  perform public.apply_review_stage(p_items);
  insert into runs (source, started_at, finished_at, ok, items_found, items_new)
    values ('review', v_started, clock_timestamp(), true, jsonb_array_length(p_items), n_kept);
  return jsonb_build_object('kept', n_kept, 'duplicates', n_dup, 'dropped', n_dropped);
end $function$;

commit;
