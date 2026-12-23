# Daily email

`send_digest.py` builds one short summary from the public tables (latest FPI flow in US$ and ₹, biggest deals of the week, new SEBI/RBI rules, and optionally news on firms the reader follows) and emails it to accounts that switched on **Daily email** (header, once signed in).

- The choice is stored on the account (`user_metadata.digest = "daily"`, plus consent time). Nothing is sent to anyone who has not switched it on.
- **Dry run by default**: without secrets the script only writes `digest_preview.html` (git-ignored).
- To go live, add two repository secrets (Settings, Secrets and variables, Actions): `SUPABASE_SERVICE_KEY` (Supabase, Project settings, API, service_role; used only to list opted-in accounts) and `RESEND_API_KEY` (free plan at resend.com). Optional `DIGEST_FROM` once a sending domain is verified; until then Resend only delivers to the account owner's own address, so test with `python3 pipeline/digest/send_digest.py --to you@example.com`.
- `.github/workflows/daily_digest.yml` runs it at 9:30 am IST.
- Not built: one-click unsubscribe links in the email (the footer says how to stop it on the site); alerts for a single firm the moment it files a deal.

# Weekly email (off)

`python pipeline/digest/send_digest.py --weekly` builds it and writes a preview; it sends only with `--send`, and only to accounts in the `weekly_email` table. To switch it on, in this order:

1. Verify a sending domain at resend.com (free plan: 100 emails a day).
2. Apply `supabase/migrations/20270116_weekly_email.sql`.
3. Check that the Clerk session token carries an `email` claim; without it the switch says "not ready yet".
4. Update the privacy page: it must say that the address is kept for this email.
5. Add the repository secrets `SUPABASE_SERVICE_KEY`, `WEEKLY_RESEND_API_KEY` and `DIGEST_FROM`.
6. Send yourself a test with `--weekly --to`, and use the stop link in it.
7. Set `WEEKLY_EMAIL = true` in `site/owner-auth.js`.
8. Uncomment the schedule in `.github/workflows/weekly_email.yml`.
