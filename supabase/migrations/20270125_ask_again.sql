-- A member whose research request failed was told "Already on your list" for ever. Now they can ask again.
-- Undo: supabase/rollback/20270125_ask_again_down.sql
create or replace function public.request_research(p_name text, p_key text, p_slug text, p_email text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  me text := auth.jwt()->>'sub';
  bad constant text := '22023';
begin
  if me is null then raise exception 'Sign in first.' using errcode = bad; end if;
  p_name := btrim(p_name);
  -- The research task reads this name, so only plain company-name characters get through.
  if p_name is null or p_name !~ '^[[:alnum:] .,&()''/-]{2,80}$' then
    raise exception 'Use a company name: letters, numbers and . , & ( ) - only.' using errcode = bad; end if;
  -- The key and address must belong to the name, or one user could file research under another firm's page.
  if p_key is null or char_length(p_key) > 100 or position(split_part(p_key, ' ', 1) in lower(p_name)) = 0
     or p_slug is null or p_slug !~ '^[a-z0-9-]{1,100}$'
     or position(split_part(p_slug, '-', 1) in regexp_replace(lower(p_key), '[^a-z0-9]+', '-', 'g')) = 0 then
    raise exception 'That name could not be matched. Check the spelling.' using errcode = bad; end if;

  perform pg_advisory_xact_lock(hashtext(me));   -- so two clicks at once cannot pass the daily limit
  -- A name whose last research failed may be asked for again, until it has failed 3 times in a day.
  if exists (select 1 from research_interest where clerk_id = me and holder_key = p_key)
     and (exists (select 1 from investor_briefs where holder_key = p_key)
       or coalesce((select status from research_requests where holder_key = p_key order by created_at desc limit 1), 'queued') <> 'failed'
       or (select count(*) from research_requests where holder_key = p_key and status = 'failed' and created_at > now() - interval '1 day') >= 3) then
    return 'Already on your list.'; end if;
  if (select count(*) from research_interest where clerk_id = me and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You can ask for 3 a day. Try again tomorrow.' using errcode = bad; end if;

  insert into research_interest (clerk_id, email, holder_key, slug, name)
    values (me, left(coalesce(auth.jwt()->>'email', p_email), 320), p_key, p_slug, p_name)
    on conflict (clerk_id, holder_key) do update set created_at = now();
  if exists (select 1 from investor_briefs where holder_key = p_key) then return 'Ready now. Open it from your list.'; end if;
  if (select count(*) from research_requests where status = 'queued') >= 30 then
    raise exception 'The research queue is full. Try again later.' using errcode = bad; end if;
  insert into research_requests (name, holder_key, slug) values (p_name, p_key, p_slug)
    on conflict (holder_key) where status = 'queued' do nothing;
  return 'Queued. It appears here when ready.';
end $$;
