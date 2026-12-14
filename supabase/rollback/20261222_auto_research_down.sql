alter table public.research_requests drop column if exists auto;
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
