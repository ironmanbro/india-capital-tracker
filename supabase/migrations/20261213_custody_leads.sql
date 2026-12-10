-- Owner's lead list. Only the signed-in owner can read it; only the lead finder (which holds the upload key) can replace it.
-- The key itself lives on the owner's laptop; app_secrets keeps its SHA-256.
create table if not exists public.custody_leads (
  id bigint generated always as identity primary key,
  investor text not null, source text, likely_foreign text, country text, deals int, total_usd_mn numeric,
  indian_companies text, latest_date text, link text, first_seen date, read_by_ocr text
);
alter table public.custody_leads enable row level security;
revoke all on public.custody_leads from anon, authenticated;
grant select on public.custody_leads to authenticated;
create policy "owner reads leads" on public.custody_leads for select to authenticated using (public.is_admin());

create or replace function public.replace_leads(p_key text, p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') is distinct from (select value from app_secrets where name = 'leads_upload_hash') then
    raise exception 'wrong upload key' using errcode = '42501'; end if;
  -- a broken run must not wipe a good list
  if jsonb_array_length(p_rows) < 100 then raise exception 'too few rows' using errcode = '22023'; end if;
  delete from custody_leads where true;
  insert into custody_leads (investor, source, likely_foreign, country, deals, total_usd_mn, indian_companies, latest_date, link, first_seen, read_by_ocr)
    select investor, source, likely_foreign, country, deals, total_usd_mn, indian_companies, latest_date, link, first_seen, read_by_ocr
    from jsonb_populate_recordset(null::custody_leads, p_rows);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.replace_leads(text, jsonb) from public;
grant execute on function public.replace_leads(text, jsonb) to anon;
