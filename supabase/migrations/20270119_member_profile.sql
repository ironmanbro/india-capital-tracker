-- Applied to the live project on 23 Dec 2026, with the privacy notice of the same date.
-- Who signed up: name, firm, kind of firm, role, and whether they agreed to be contacted. Nothing about pages they open or searches.
-- Members get no table access: they read and save only their own row through two functions. Only the owner can list them.
create table if not exists public.member_profile (
  clerk_id text primary key,
  email text check (char_length(email) <= 320),
  name text not null check (char_length(name) between 2 and 80),
  firm text not null check (char_length(firm) between 2 and 120),
  kind text not null check (kind in ('Custodian or bank', 'Law or tax firm', 'Fund administrator', 'Fund or asset manager', 'Investment bank or adviser', 'Company or startup', 'Media or research', 'Student', 'Other')),
  role text not null check (char_length(role) between 2 and 80),
  may_contact boolean not null default false,
  contact_agreed_at timestamptz,                       -- when they ticked the box; empty when they did not, or took it back
  notice text not null,                                -- the date of the privacy notice they were shown
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.member_profile enable row level security;
revoke all on public.member_profile from anon, authenticated;

create or replace function public.my_profile() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', name, 'firm', firm, 'kind', kind, 'role', role, 'may_contact', may_contact)
  from member_profile where clerk_id = auth.jwt()->>'sub' $$;

create or replace function public.save_profile(p_name text, p_firm text, p_kind text, p_role text, p_contact boolean, p_notice text, p_email text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me text := auth.jwt()->>'sub';
begin
  if me is null then raise exception 'Sign in first.' using errcode = '22023'; end if;
  p_name := btrim(p_name); p_firm := btrim(p_firm); p_role := btrim(p_role);
  if coalesce(char_length(p_name), 0) not between 2 and 80 or coalesce(char_length(p_firm), 0) not between 2 and 120 or coalesce(char_length(p_role), 0) not between 2 and 80 then
    raise exception 'Fill in your name, firm and role.' using errcode = '22023'; end if;
  -- shortcut: the email comes from the browser unless the token carries it, so treat it as unproven until they reply.
  insert into member_profile as m (clerk_id, email, name, firm, kind, role, may_contact, contact_agreed_at, notice)
    values (me, left(coalesce(auth.jwt()->>'email', p_email), 320), p_name, p_firm, p_kind, p_role, coalesce(p_contact, false), case when p_contact then now() end, left(p_notice, 20))
  on conflict (clerk_id) do update set email = excluded.email, name = excluded.name, firm = excluded.firm, kind = excluded.kind, role = excluded.role,
    may_contact = excluded.may_contact, contact_agreed_at = case when excluded.may_contact then coalesce(m.contact_agreed_at, now()) end, notice = excluded.notice, updated_at = now();
end $$;

create or replace function public.member_list() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(m) - 'clerk_id' order by m.created_at desc), '[]'::jsonb) from member_profile m);
end $$;

revoke execute on function public.my_profile(), public.save_profile(text, text, text, text, boolean, text, text), public.member_list() from public, anon;
grant execute on function public.my_profile(), public.save_profile(text, text, text, text, boolean, text, text), public.member_list() to authenticated;
