-- NOT YET APPLIED to the live project. Apply only AFTER the matching site version is live: the older page asks for these columns with
-- every directory row and would show an empty GIFT City directory.
-- Names, phones and emails of people at GIFT City firms stop being readable with the public key. The owner's leads function still reads them.
-- To undo: grant select on public.ifsca_contacts to anon, authenticated; and re-create the policy below for select using (true).
drop policy if exists "public read ifsca_contacts" on public.ifsca_contacts;
revoke all on public.ifsca_contacts from anon, authenticated;
