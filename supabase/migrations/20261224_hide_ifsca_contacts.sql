-- Applied to the live project on 23 Dec 2026, AFTER the matching site version went live: the older page asked for these columns with
-- every directory row and would have shown an empty GIFT City directory.
-- Names, phones and emails of people at GIFT City firms stop being readable with the public key. The owner's leads function still reads them.
-- To undo: grant select on public.ifsca_contacts to anon, authenticated; and re-create the policy below for select using (true).
drop policy if exists "public read ifsca_contacts" on public.ifsca_contacts;
revoke all on public.ifsca_contacts from anon, authenticated;
