# FPI Regulation Library: go-live checklist (owner actions)

Do these in order. Nothing here has been run against production by the build. Spec: `docs/superpowers/specs/2026-12-08-fpi-regulation-library-design.md`. Plan: `docs/superpowers/plans/2026-12-09-fpi-regulation-library.md`. Source terms: `docs/superpowers/plans/2026-12-09-source-terms.md` (read it before steps 5 and 7; it is not legal advice).

What exists in the repository: collectors for five sources in `pipeline/regs/sources/` (DPIIT, BSE, CBDT, and NSE and FIU-IND which are disabled by default, see step 5), run by `.github/workflows/regs_collect.yml` every 3 hours; SEBI, RBI and IFSCA regulation rows come from the older Supabase edge functions (`regs`, `ifsca-regs`); the Regulation tab in `site/index.html`; a verified seed of 20 rows; the daily review prompt in `pipeline/REVIEW_PROMPT.md`.

## 1. Review and apply the database migration

1. Read `supabase/migrations/20261209_regulation_library.sql` (adds five columns to `events`: `reg_status`, `topics`, `verified_on`, `reg_number`, `supersedes_hint`; replaces the `stories` view, `review_queue` and `apply_review`). Read the undo script `supabase/rollback/20261209_regulation_library_down.sql` so you know what step 10 does.
2. Apply the migration through the Supabase API (ask Claude to apply it with the Supabase connector, or paste the file into the Supabase SQL editor). The migration is idempotent (`add column if not exists`, `create or replace`), so a second run is harmless. It takes a brief lock on `events` (it sets a 5 second `lock_timeout` and fails rather than waiting); apply it off-peak, for example late evening India time.
3. Then run `supabase/tests/regulation_library.sql` in the SQL editor. It inserts test rows and ends with `rollback`, so nothing is kept.
4. Success: the migration returns without error; the test script finishes without an `exception` message. Failure: an error naming the check that failed. Stop and send it to Claude; do not continue.

## 1b. Install the updated review prompt (right after step 1, before any collection in step 5)

The daily review is a claude.ai scheduled task, outside this repository.
1. Open `pipeline/REVIEW_PROMPT.md`; copy everything below the `---` line.
2. In claude.ai, open the existing daily 9am review task (Supabase connector attached) and replace its prompt with the copied text.
3. Run the task once by hand.
4. Success: its last line is one line of counts in the form "reviewed / kept / regulation kept / duplicates / dropped / still pending". If it says "NO SUPABASE TOOL", the connector is not attached. If a call fails twice it stops; send Claude the error.

After the review, kept regulation rows appear on the Regulation tab with the badge "Auto-reviewed". Be clear that the review is automated (an AI model), not a human check.

Why this order: the migration queues rows from fiu, cbdt, nse, bse and dpiit for review as soon as they exist. The old prompt only accepts regulation rows from SEBI and RBI, so if the 9am task runs with the old prompt it marks collected rows from the new sources as irrelevant and reviewed; those rows never return (they leave the queue and their dedup key blocks re-insertion). Order: migration (1), prompt (1b), then collect (5). If you cannot install the prompt immediately, pause the daily task until you have.

## 2. Confirm the GitHub Actions secrets

GitHub, repository Settings, Secrets and variables, Actions. Both `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` must be listed (names only; values are hidden). No new secret is needed. Success: both names are there. If one is missing, add it before step 5.

## 3. Merge the branch to `main`

Merge the pull request for this branch into `main`. Cloudflare publishes `site/` on every push to `main` (about a minute or two). The workflows also only become runnable from the Actions tab once they are on the default branch.

If you merge before step 1, the Regulation tab still loads: it falls back to the older column list when the new columns do not exist yet, so it shows documents without the new badges. Do step 1 first anyway so the daily review can use the new fields.

## 4. Run the access probe from GitHub Actions

Actions tab, workflow "Regulation sources access probe" (`regs_probe`), Run workflow. Open the run; the table is in the job summary. Success: a table of 13 URLs with a status each.

The development container saw: 200 for SEBI, RBI, FIU-IND (only a 247 byte stub), IFSCA, NSE, BSE, CCIL and DPIIT; 403 for incometaxindia.gov.in and cdslindia.com; an SSL error for nsdl.co.in. See `docs/superpowers/plans/2026-12-09-probe-results.md`. The Actions answer may differ.

Decision rules, for each source that does not answer 200 from Actions:
- Do not work around it (no proxies, no header tricks, no bypassing a bot wall).
- Record it in `pipeline/SOURCES.md` (add the Actions result next to the dev-container result) and in the source's note in `SOURCE_NOTES` in `pipeline/regs/sources/__init__.py`, so the run output says what is not covered.
- If a source that is registered and enabled (`dpiit`, `bse`, `cbdt`; `nse` and `fiu` only if you opted them in) is blocked from Actions, expect it to fail every run and turn the workflow red once its stale threshold passes (step 5). Either leave it red on purpose and tell the bank it is not covered, or ask Claude to remove it from `SOURCES`.
- NSDL, CDSL, CCIL and Income-tax's `incometaxindia.gov.in` have no collector in this workflow; the probe result is only a record.

## 5. Run the collector: locally with --dry-run, then for real

**Terms of use first.** The `nse` and `fiu` sources are disabled by default: NSE's terms prohibit automated collection and FIU-IND's restrict commercial use (see the source-terms document). They run only if you set `REGS_ENABLE=nse,fiu` (a comma list; for example in the workflow's `env:` block). Leave them off unless you have decided, ideally with counsel, to turn them on. A disabled source prints `<name>: disabled (terms of use; set REGS_ENABLE=nse,fiu)` and is never counted as failed or stale.

1. Dry run, from the repository root, locally (needs no secrets, writes nothing): `python -m pipeline.regs.run --dry-run`. Success: one line per enabled source, `<name>: <found> found, <kept> kept (dry run)`, then the `NOTE` lines. The workflow itself has no dry-run switch, so this is the only dry run.
2. Real run (only after steps 1 and 1b): Actions tab, workflow "Collect regulation updates" (`regs_collect`), Run workflow. It runs `python -m pipeline.regs.run` (needs the two secrets from step 2). Open the run log.

Read the log:
- One line per source: `<name>: <found> found, <kept> kept, <new> new`. Sources: `dpiit`, `bse`, `cbdt` (plus `nse` and `fiu` if enabled). `FAILED <reason>` means that source failed; the others still ran.
- Then one `NOTE <source>: ...` line per source. These are the honest coverage limits (see "Known limits" below). Keep them in view when you talk about coverage.
- A final `STALE (no successful run that found items within its threshold): <name> (<days>d)` line, if any.

Run result: green means at least one source worked and no source is stale. Red (exit 1) means either every source failed, or a source has had no successful run that found items within its own threshold (dpiit 30 days, cbdt 14, bse 7, others 3; `STALE_DAYS` in `pipeline/regs/sources/__init__.py`), or the stale check itself could not read the `runs` table. A source that fails while the others work stays green but is logged as failed in the `runs` table (`ok = false`); check the log lines, not only the colour.

The stale check counts a run as healthy when it succeeded and found at least one item (found, not newly stored), so a source with nothing new but a working page stays green. It has a first-run grace: a source whose oldest `runs` row is newer than its threshold is not judged yet.

Newly collected documents do not appear on the site yet; they wait for the daily review (step 6). After this manual run, the 3-hourly schedule (`15 */3 * * *`, UTC) takes over; no action is needed.

## 6. Review prompt (already done in step 1b)

If you skipped step 1b, do it now, before the daily review next runs. See step 1b.

## 7. Load the verified seed

1. Open `pipeline/regs/seed/fpi_core.json` and read the 20 entries (title, number, date, URL, status, the quoted evidence). Also read `pipeline/regs/seed/UNVERIFIED.md`, the list of documents that were deliberately not added.
2. From the repository root: `python -m pipeline.regs.seed --dry-run`. Success: `dry run: would write 20 rows` (with the two variables set it also prints the insert and update split; it only reads).
3. Set the two environment variables in your shell (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`; never paste the values into a chat) and run `python -m pipeline.regs.seed --apply --yes`. Success: `seed: 20 rows, I inserted, U updated`. Documents that already exist in production are UPDATED in place, not duplicated; only the rest are inserted. Run `python -m pipeline.regs.seed --dry-run` with the two variables set first to see the split without writing: about 10 of the 20 documents already exist (SEBI circulars, FPI and FVCI Regulations, and the RBI VRR, Master Direction 2025 and Directions 2026 pages stored under other URLs), so expect roughly 10 inserts and 10 updates, not 20 new. Re-running is safe and re-applies the verified values, so a later correction to the JSON file does reach the stored rows.
4. Existing documents: an update sets `classifier='review'`, `reg_status`, `verified_on`, `topics`, `reg_number`, the title and URL (verbatim from the seed), type, regulator, instruments, dates and summary, makes the row a regulation row again, and clears `duplicate_of`. Note: the earlier review had marked three seed documents (the SEBI FPI Regulations, the FVCI Regulations and SWAGAT-FI) as `irrelevant`; the seed re-asserts them as regulation rows, which is intended. Three RBI documents are stored under other URLs; the seed lists them in `match_url` so they are updated rather than duplicated. The 2026 Directions exist as two production rows (Id=13778, the surviving one, and Id=13779, marked a duplicate of it); the seed updates the surviving row and never changes `duplicate_of` links, so the document shows once. A matched row that is itself a duplicate is resolved to the row it points at. Updates are made one row at a time, not in one transaction; if a run stops part-way, it is safe to re-run (it re-applies the same values). A collected copy of a document under a URL the seed does not know is not detected; look for doubles on the Regulation tab after loading.

Do this before step 8 so the spot-check can include seed rows.

## 8. Spot-check five items on the Regulation tab

Open the site's Regulation tab (production site, after step 3 deploys). Pick five items from different regulators, at least two from the seed (badge "Verified", loaded in step 7) and at least two newly collected ones that the daily review (step 6) has published. For each, click the official link and compare title, date, number and regulator with the official page. Success: all five match. Any mismatch: note the item and tell Claude; do not present the library to the bank until it is explained.

## 9. Check that a quiet source shows up

Each run of each source writes a row to the `runs` table with the source name `regs_<name>`. Run this in the Supabase SQL editor, any time:

```sql
select source, max(started_at) filter (where ok and items_found > 0) from runs where source like 'regs_%' group by 1;
```

Success: each source has a recent date. A source whose date is older than its threshold (dpiit 30 days, cbdt 14, bse 7, others 3) is stale; the collector prints `STALE (...): <name> (<days>d)` and the Actions run turns red. A source that always runs but never finds anything (for example a page whose layout changed) is meant to raise an error rather than return zero, so it shows as `FAILED` in the log and `ok = false` in `runs`. The older edge functions (`regs`, `ifsca-regs`) are not covered by this check.

## 10. Rollback (how and when)

When: the Regulation tab or the existing deal pages break after step 1, or the daily review misbehaves, and a fix is not quick. How: run `supabase/rollback/20261209_regulation_library_down.sql` in the SQL editor (it drops and recreates `story_counts` and `stories`, restores the previous review functions, and drops the five new columns). Warning: dropping the columns deletes their contents, including `reg_status`, `topics` and `verified_on` for every row, seed included. Before rolling back, ask Claude to export those columns. After a rollback, set the claude.ai review prompt back to the previous version and disable `regs_collect` (Actions, workflow menu, Disable workflow), because the collector needs the new columns. The rollback keeps the review gate for the 11 sources (sebi, rbi, ifsca, fiu, cbdt, nsdl, cdsl, nse, bse, dpiit, news), so rows already collected from the new sources and not yet reviewed stay hidden from the public site; reviewed rows stay visible. Rows that were verified by the seed remain (as ordinary reviewed rows) but lose their Verified labels with the columns.

## Known limits you must not overclaim to the bank

The coverage notes below are the ones printed on every collector run (`SOURCE_NOTES` in `pipeline/regs/sources/__init__.py`) plus the seed's gaps (`pipeline/regs/seed/UNVERIFIED.md`). Do not say "every circular", "complete" or "real time".

- BSE is thin: current-day RSS notices only; BSE's circulars API returned 403 and is not worked around; no circular numbers.
- NSE (disabled by default; terms prohibit automated collection): public circulars JSON, latest 60 only; some links are zip archives.
- FIU-IND (disabled by default; terms restrict commercial use) is weak: only the "What's New" notice page (tenders, vacancies, non-compliance lists, MoUs); no publication dates; PMLA rules, circulars and guidelines are not listed anywhere the collector can read; `www.fiuindia.gov.in` returned a firewall reject, so the collector uses the bare host.
- CBDT: only the Income-tax portal's latest-news items (about 10, mostly notifications) with the portal's summary titles, not official notification titles; `incometaxindia.gov.in` (the full notifications and circulars database) is blocked and not covered.
- DPIIT: press notes and yearly compilation PDFs only; updates to the Consolidated FDI Policy are not covered.
- NSDL and CDSL (depositories) are not collected at all.
- IFSCA regulation rows come from the `ifsca-regs` edge function, which publishes without the daily review.
- SEBI and RBI come from the older `regs` edge function (RSS feeds, with a daily listing-page backup); the seed holds the base FPI documents only, and later amending SEBI circulars are not all in it.
- The daily review is automated (an AI model), labelled "Auto-reviewed"; a human spot-check comes later. Only seed rows carry "Verified" with a date, and only 20 of them exist. AI-written fields (summary, topics, status, replaces) are suggestions; a status of "superseded" that nobody verified is shown as "Possibly superseded".
- No item uses status `current`: nothing has been confirmed as in force on the day.
- Source terms: several sources restrict reuse or automated collection (see `2026-12-09-source-terms.md`). That is the owner's decision before bank use.
- The library says "Not legal advice. Check the official document." Keep that wording.
