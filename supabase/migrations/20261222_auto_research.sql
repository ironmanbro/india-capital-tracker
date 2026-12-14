-- Background research: when nobody is waiting, the worker may queue one top firm (at most 5 a day).
-- To be applied via the Supabase API after owner approval (apply_migration; no begin/commit here).

-- apply_brief and fail_brief overwrite note, so automatic rows need their own mark.
alter table public.research_requests add column if not exists auto boolean not null default false;

create or replace function public.research_worker(p_token text, p_action text, p_id bigint default null, p_data jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_name text; v_key text; v_slug text;
begin
  if not exists (select 1 from private.worker_key where hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_action = 'queue' then return public.research_queue();
  elsif p_action = 'apply' then return to_jsonb(public.apply_brief(p_id, p_data));
  elsif p_action = 'fail' then return to_jsonb(public.fail_brief(p_id, p_data #>> '{}'));
  elsif p_action = 'enqueue' then
    v_name := p_data->>'name'; v_key := p_data->>'key'; v_slug := p_data->>'slug';
    if v_name is null or v_name !~ '^[[:alnum:] .,&()''/-]{2,80}$' or coalesce(char_length(v_key), 0) not between 1 and 100
       or coalesce(v_slug, '') !~ '^[a-z0-9-]{1,100}$' then return 'false'::jsonb; end if;
    perform pg_advisory_xact_lock(hashtext('auto_research'));
    if exists (select 1 from public.research_requests where status = 'queued')
       or (select count(*) from public.research_requests where auto and created_at >= date_trunc('day', now())) >= 5
       or exists (select 1 from public.investor_briefs where holder_key = v_key and researched_at > now() - interval '90 days')
       or exists (select 1 from public.research_requests where holder_key = v_key and status = 'failed' and coalesce(done_at, created_at) > now() - interval '90 days')
    then return 'false'::jsonb; end if;
    insert into public.research_requests (name, holder_key, slug, note, auto) values (v_name, v_key, v_slug, 'auto', true);
    return 'true'::jsonb;
  end if;
  raise exception 'unknown action' using errcode = '22023';
end $f$;
