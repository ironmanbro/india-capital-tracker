-- Door for the unattended research worker. Copy of research-queue/worker_access.sql without the key; already live.
create schema if not exists private;
create table if not exists private.worker_key (hash bytea primary key);

create or replace function public.research_worker(p_token text, p_action text, p_id bigint default null, p_data jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $f$
begin
  if not exists (select 1 from private.worker_key where hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_action = 'queue' then return public.research_queue();
  elsif p_action = 'apply' then return to_jsonb(public.apply_brief(p_id, p_data));
  elsif p_action = 'fail' then return to_jsonb(public.fail_brief(p_id, p_data #>> '{}'));
  end if;
  raise exception 'unknown action' using errcode = '22023';
end $f$;
revoke all on function public.research_worker(text, text, bigint, jsonb) from public, authenticated;
grant execute on function public.research_worker(text, text, bigint, jsonb) to anon;
