-- Weekly email: who asked for it, and a way to stop it from the email itself. New objects only; nothing existing changes.
-- NOT APPLIED YET. Apply when the weekly email is switched on (pipeline/digest/README.md lists every step).
-- One row = one person who switched it on themselves. Stopping deletes the row, so no address is kept.
create table if not exists public.weekly_email (
  clerk_id text primary key,
  email text not null check (char_length(email) between 3 and 320),
  consent_at timestamptz not null default now(),
  token uuid not null unique default gen_random_uuid());
alter table public.weekly_email enable row level security;   -- no policies: only the sender (service key) and the functions below reach it
revoke all on public.weekly_email from public, anon, authenticated;
grant select on public.weekly_email to service_role;

-- The signed-in reader's own switch: true = on, false = off, nothing = just say how it stands.
-- The address comes only from the signed token, so nobody can sign up somebody else.
create or replace function public.set_weekly_email(p_on boolean default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare me text := auth.jwt()->>'sub'; mail text := auth.jwt()->>'email';
begin
  if me is null then raise exception 'Sign in first.' using errcode = '22023'; end if;
  if p_on then
    if coalesce(mail, '') = '' then raise exception 'The weekly email is not ready yet.' using errcode = '22023'; end if;
    insert into weekly_email (clerk_id, email) values (me, mail) on conflict (clerk_id) do update set email = excluded.email;
  elsif not p_on then delete from weekly_email where clerk_id = me;
  end if;
  return exists (select 1 from weekly_email where clerk_id = me);
end $$;

-- The link in each email. Same answer for a known and an unknown token.
create or replace function public.stop_weekly_email(p_token uuid) returns void
language sql security definer set search_path = public as $$ delete from weekly_email where token = p_token $$;

revoke execute on function public.set_weekly_email(boolean), public.stop_weekly_email(uuid) from public, anon, authenticated;
grant execute on function public.set_weekly_email(boolean) to authenticated;
grant execute on function public.stop_weekly_email(uuid) to anon, authenticated;
