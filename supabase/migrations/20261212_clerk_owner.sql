-- The owner can sign in with Clerk (third-party auth) as well as with the old Supabase account.
-- Compares the token's subject as text: Clerk ids ("user_...") are not uuids, so auth.uid() would fail on them.
create table if not exists public.clerk_admins (clerk_id text primary key);
alter table public.clerk_admins enable row level security;
revoke all on public.clerk_admins from anon, authenticated;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.app_admins where user_id::text = auth.jwt()->>'sub')
      or exists (select 1 from public.clerk_admins where clerk_id = auth.jwt()->>'sub') $$;
