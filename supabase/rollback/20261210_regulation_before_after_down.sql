-- Rollback for 20261210_regulation_before_after.sql: restores the 20261209 stories view and apply_review, then drops the change_* columns.
-- WARNING, DATA LOSS: drops change_before, change_after, change_quote and change_checked_on for every row. Export them first if needed.
-- stories and story_counts are dropped and recreated because a view cannot lose columns via CREATE OR REPLACE.
begin;
set local lock_timeout = '5s';
drop view if exists public.story_counts;
drop view if exists public.stories;
create view public.stories as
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


alter view public.stories owner to postgres;
grant select, maintain on public.stories to anon, authenticated;
grant all on public.stories to service_role;
create view public.story_counts with (security_invoker = true) as
 SELECT event_type,
    count(*)::integer AS total,
    count(*) FILTER (WHERE COALESCE(published_at, fetched_at) >= (now() - '7 days'::interval))::integer AS last_7d
   FROM stories
  WHERE status <> 'ignored'::text
  GROUP BY event_type;
alter view public.story_counts owner to postgres;
grant select, maintain on public.story_counts to anon, authenticated;
grant all on public.story_counts to service_role;
alter table public.events
  drop column if exists change_before, drop column if exists change_after,
  drop column if exists change_quote, drop column if exists change_checked_on;
commit;
