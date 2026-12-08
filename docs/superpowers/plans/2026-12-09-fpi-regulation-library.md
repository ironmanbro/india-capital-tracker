# FPI Regulation Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Collect every regulation relevant to FPIs from all regulators every few hours, have the existing daily Claude review keep and tag the FPI-relevant ones, and show them on the Regulation tab, live the same day.

**Architecture:** A new Python collector package `pipeline/regs/` runs from GitHub Actions (own IPs) and inserts raw rows into the existing review queue (`events`, event_type `regulation`, classifier `rules`) exactly like the `regs` edge function does for SEBI/RBI. The existing daily claude.ai review task (`pipeline/REVIEW_PROMPT.md`) decides relevance and writes summary/tags/status via `apply_review`. The existing Regulation tab in `site/index.html` gets status badges and topic/regulator filters. SEBI/RBI stay with the `regs` edge function; IFSCA stays with `ifsca-regs`.

**Tech Stack:** Python 3.12 (`requests`, `beautifulsoup4`, `pytest`), GitHub Actions, Supabase (Postgres, PostgREST, `execute_sql`), vanilla JS in `site/index.html`, Playwright tests in `tests/`.

**Spec:** `docs/superpowers/specs/2026-12-08-fpi-regulation-library-design.md` (v3, approved 2026-12-08)

## Global Constraints

- Free sources only; no paid APIs or feeds.
- Facts (title, date, number, URL, regulator) come verbatim from the source, never from AI.
- AI-written fields (summary, topics, status, supersession) are labelled "suggested"; a non-verified `superseded` shows as "Possibly superseded".
- `reg_status` (regulation status) defaults to `unknown`, never `current`. Do not confuse it with the existing `events.status` (workflow state).
- Ruling (found by Task 1 recon of the live database): `apply_review` currently updates only sources `news`, `sebi`, `rbi` and the `stories` view hides `nse%` sources without an amount; Task 1 must extend both for regulation rows. The JSON key for regulation status in `apply_review` items is `reg_status`.
- Access: official public pages only; browser-style User-Agent allowed; about 1 request/second; retries with back-off. Never bypass CAPTCHAs, logins or IP blocks; if blocked, log the failure and show it, do not work around it.
- One failing source never stops the others. Alert when a source gives zero new items for 3 days.
- Items publish after the daily review only (same-day = live after the morning review). Cloudflare ~2 min edge cache accepted.
- Do not change `pipeline/site_v2/build_regs.py`: its "fewer than 100 rows" failure only keeps the last good data, it does not break the deploy.
- SQL lives in `supabase/migrations/`; the live `review_queue`/`apply_review`/`stories` definitions were applied directly to Supabase and are NOT in the repo, so Task 1 reads them from the database before changing them.
- Never commit or print secrets. Secret names: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (already GitHub Actions secrets).
- Disclaimer on the library: not legal advice, check the official document.
- Bank-grade (owner will present this to a bank): every item keeps an audit trail (source URL, `fetched_at`, review time); coverage claims must be honest (show which sources are live and when each last returned items); source terms of use must be reviewed before any commercial or bank use (owner decision, see Task 10).

## Review Focus

1. Same document reached by two URL variants (tracking params, trailing slash, `#fragment`): one row only (Task 2).
2. A source returns HTTP 200 but its layout changed so zero items parse: the fetcher must raise, so the run is logged `ok=false`, not "0 new" (Tasks 5, 6).
3. Undated or PDF-only items: stored with `issued_on` null, shown as "Undated", sorted last, never crash the page (Task 8).
4. Hostile or odd titles (`<img onerror=...>`, very long, non-ASCII): escaped everywhere on the page (Task 8).
5. AI says `superseded` but nobody verified it: badge reads "Possibly superseded"; only `verified_on` set shows plain status (Task 8).

---

## File Structure

| File | Responsibility |
|---|---|
| `supabase/migrations/20261209_regulation_library.sql` | New columns, updated `review_queue`, `apply_review`, `stories` |
| `supabase/tests/regulation_library.sql` | Transactional SQL smoke test (rolls back) |
| `pipeline/regs/common.py` | `RawItem`, polite `get()` |
| `pipeline/regs/normalise.py` | `RawItem` to queue row, URL canonicalising, doc type, supersession hints |
| `pipeline/regs/load.py` | Upsert rows, log runs, stale-source check |
| `pipeline/regs/run.py` | CLI: run all sources, isolate failures |
| `pipeline/regs/sources/*.py` | One module per source, each `fetch() -> list[RawItem]` |
| `pipeline/regs/tests/` | pytest tests + saved HTML fixtures |
| `.github/workflows/regs_probe.yml`, `regs_collect.yml` | Access proof; scheduled collection |
| `pipeline/REVIEW_PROMPT.md` | Widened regulation rules for the daily review |
| `site/index.html` (Regulation tab, ~lines 3081-3140) | Badges, topic/status/regulator filters |
| `pipeline/regs/seed/fpi_core.json` + `seed.py` | Hand-verified core instruments |

---

### Task 1: Database columns and review functions

**Files:**
- Create: `supabase/migrations/20261209_regulation_library.sql`, `supabase/tests/regulation_library.sql`

**Interfaces:**
- Produces on `events`: `reg_status text not null default 'unknown' check (reg_status in ('unknown','current','amended','superseded'))` (NOT `status`: `events.status` already exists as the workflow state, default 'new'), `topics text[] not null default '{}'`, `verified_on date null`, `reg_number text null`, `supersedes_hint text[] not null default '{}'`.
- Produces: `stories` view exposes the five new columns; `review_queue(n)` pending rows include `reg_number`, `supersedes_hint` and accept sources `fiu`, `cbdt`, `nsdl`, `cdsl`, `nse`, `bse`, `dpiit` (besides `sebi`, `rbi`, `ifsca`); `apply_review` accepts regulation items with `status`, `topics`, `instruments`, `reg_number`.

- [ ] **Step 1: Dump current definitions.** With the Supabase tool `execute_sql` on project `urpphqybqmxlwhjghsmf` run `select pg_get_functiondef('public.review_queue(integer)'::regprocedure)`, same for `apply_review(jsonb)`, and `select pg_get_viewdef('public.stories'::regclass)`. Paste them into the migration file as the starting point (adjust the signatures if the dump says otherwise).
- [ ] **Step 2: Write the failing SQL test** `supabase/tests/regulation_library.sql`: inside `begin; ... rollback;` insert one `events` row (source `fiu`, event_type `regulation`, classifier `rules`, unique dedup_key), call `select public.review_queue(10)` and assert the row appears; call `apply_review` with `[{"id":<id>,"relevant":true,"event_types":["regulation"],"regulator":"FIU-IND","instruments":["FPI"],"topics":["KYC/AML"],"reg_status":"unknown","doc_type":"circular","issued_on":"2026-12-01","effective_on":null,"summary":"x"}]`; assert the `stories` row has `topics = {KYC/AML}`, `reg_reg_status = 'unknown'`, `verified_on is null`.
- [ ] **Step 3: Run it to confirm it fails** (`execute_sql` with the file's contents). Expected: error, unknown column `topics` / row not in queue.
- [ ] **Step 4: Write the migration**: add the five columns, extend the source list in `review_queue` and the regulation branch of `apply_review` (write `reg_status`, `topics`, `reg_number` when given; leave `verified_on` untouched), recreate `stories` with the new columns. One line header comment saying it was applied via the Supabase API on the date.
- [ ] **Step 5: Apply** with Supabase `apply_migration` (the owner approves the prompt), re-run the SQL test. Expected: passes, nothing persisted.
- [ ] **Step 6: Commit** `git add supabase && git commit -m "feat: regulation library columns and review functions"`

### Task 2: Normalise raw items to queue rows

**Files:**
- Create: `pipeline/regs/__init__.py`, `pipeline/regs/common.py`, `pipeline/regs/normalise.py`, `pipeline/regs/tests/test_normalise.py`

**Interfaces:**
- Produces `common.RawItem` dataclass: `source: str, regulator: str, title: str, url: str, summary: str = "", published: date | None = None, number: str | None = None`.
- Produces `normalise.canonical_url(url: str) -> str`; `normalise.doc_type(title: str) -> str` (same values as `docType` in `supabase/functions/regs/index.ts`: consultation paper, master direction, press note, circular, notification, other); `normalise.supersession_hints(text: str) -> list[str]`; `normalise.to_event_row(item: RawItem) -> dict | None`.

- [ ] **Step 1: Write failing tests** in `test_normalise.py`:
  - `test_canonical_url_strips_tracking_fragment_slash`: `canonical_url("https://x.gov.in/a/?utm_source=z#top")` equals `"https://x.gov.in/a"`.
  - `test_row_matches_edge_function_shape`: `to_event_row(RawItem("fiu","FIU-IND","Guidelines on KYC for FPIs","https://x.gov.in/a","",date(2026,12,1)))` has `dedup_key == "fiu:https://x.gov.in/a"`, `title_key` equal to it, `event_type == "regulation"`, `event_types == ["regulation"]`, `classifier == "rules"`, `priority == 3`, `confidence == 0.5`, `region == "india"`, `issued_on == "2026-12-01"`, `published_at` an ISO string, `query_tag == "regulation"`, `source_name == "FIU-IND"`, `regulator == "FIU-IND"`, `"FPI" in instruments`.
  - `test_enforcement_orders_dropped`: a title "Order in the matter of X Ltd" returns `None`.
  - `test_undated_item_kept`: `published=None` gives `issued_on is None` and `published_at is None`.
  - `test_supersession_hints`: `"in supersession of Circular No. SEBI/HO/AFD/2023/12 dated Jan 5, 2023"` returns `["SEBI/HO/AFD/2023/12"]`; text without such a phrase returns `[]`.
  - `test_doc_type_cases`: one assert per doc type value.
- [ ] **Step 2: Run** `cd pipeline && python -m pytest regs/tests/test_normalise.py -v`. Expected: FAIL, module missing.
- [ ] **Step 3: Implement** the four functions. Reuse the regexes `ORDERS`, `RULE_DOCS`, `REG_TERMS`, `MORE_TERMS` and the `INSTRUMENTS` list from `supabase/functions/regs/index.ts` (port to Python; keep a comment saying the two must stay in step). `to_event_row` also sets `reg_number` and `supersedes_hint`. Add `PMLA`, `Tax`, `Debt` terms to the in-scope check (collect wide: the daily review decides scope).
- [ ] **Step 4: Run tests.** Expected: all PASS.
- [ ] **Step 5: Commit** `git add pipeline/regs && git commit -m "feat: normalise regulation items for the review queue"`

### Task 3: Loader, runner, stale-source check

**Files:**
- Create: `pipeline/regs/load.py`, `pipeline/regs/run.py`, `pipeline/regs/sources/__init__.py`, `pipeline/regs/tests/test_run.py`

**Interfaces:**
- Consumes: `normalise.to_event_row`, `common.RawItem`.
- Produces `load.upsert_events(rows: list[dict], url: str, key: str) -> int` (PostgREST `POST /rest/v1/events?on_conflict=dedup_key` with `Prefer: resolution=ignore-duplicates,return=representation`; returns count of new rows; batches of 200); `load.log_run(source: str, started: datetime, ok: bool, found: int, added: int, error: str | None, url: str, key: str) -> None` (inserts into `runs`: `source, started_at, finished_at, ok, items_found, items_new, error`; use source name `regs_<name>`); `load.stale_sources(names: list[str], days: int, url: str, key: str) -> list[str]` (names with no `runs` row having `items_new > 0` in `days`).
- Produces `sources.SOURCES: dict[str, Callable[[], list[RawItem]]]`; `run.main(argv) -> int` (flags `--dry-run`, `--only NAME`; env `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`; exit code 1 only if every source failed or a source is stale).

- [ ] **Step 1: Write failing tests** in `test_run.py` using fake sources and a monkeypatched `load`: `test_one_failing_source_does_not_stop_others` (one source raises, the other's rows are upserted, exit code 0, failure logged with `ok=False`); `test_dry_run_writes_nothing`; `test_all_sources_failed_returns_1`; `test_stale_source_returns_1_and_is_listed_in_output`.
- [ ] **Step 2: Run** `cd pipeline && python -m pytest regs/tests/test_run.py -v`. Expected: FAIL.
- [ ] **Step 3: Implement** `load.py` with stdlib `urllib` like `pipeline/load_feeds.py` (never log keys) and `run.py`. Sources are registered by importing modules in `sources/__init__.py` (starts as an empty dict).
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: regulation collector runner and loader"`

### Task 4: Workflows and the production-access gate

**Files:**
- Create: `pipeline/regs/probe.py`, `.github/workflows/regs_probe.yml`, `.github/workflows/regs_collect.yml`

**Interfaces:**
- Produces `probe.py`: `python pipeline/regs/probe.py` prints a markdown table `url | status | bytes | seconds` for: SEBI RSS and circulars listing, RBI notifications RSS and `NotificationUser.aspx`, FIU-IND, IFSCA, CBDT/incometaxindia.gov.in notifications page, NSDL, CDSL, NSE circulars, BSE notices, CCIL. Uses `common.get`. Never raises on HTTP errors.
- `regs_probe.yml`: `workflow_dispatch` only; runs the probe and appends the table to `$GITHUB_STEP_SUMMARY`.
- `regs_collect.yml`: cron `15 */3 * * *` plus `workflow_dispatch`; installs `pipeline/collectors/requirements.txt`, runs `python -m pipeline.regs.run` with the two secrets; `timeout-minutes: 15`; `permissions: contents: read`.

- [ ] **Step 1: Write `probe.py`** and the two workflows (copy checkout/python setup style from `cron_sync.yml`).
- [ ] **Step 2: Push the branch and run `regs_probe.yml`** from the Actions tab (workflow_dispatch needs the file on the default branch: if so, tell the owner to run it after merge, or run the probe locally for a first look and mark the Actions result as pending).
- [ ] **Step 3: GATE.** Record the table in `docs/superpowers/plans/2026-12-09-probe-results.md`. Any source blocked from Actions: do NOT work around it; list it, and drop its source task or switch it to its RSS/archive fallback. Report to the owner before continuing past Task 4.
- [ ] **Step 4: Commit** `git commit -m "feat: regulation collector workflows and access probe"`

### Task 5: Sources FIU-IND and CBDT

**Files:**
- Create: `pipeline/regs/sources/fiu.py`, `pipeline/regs/sources/cbdt.py`, `pipeline/regs/tests/fixtures/fiu_list.html`, `cbdt_list.html`, `pipeline/regs/tests/test_sources_gov.py`
- Modify: `pipeline/regs/sources/__init__.py` (register `fiu`, `cbdt`)

**Interfaces:**
- Produces `fiu.fetch() -> list[RawItem]` (source `fiu`, regulator `FIU-IND`), `cbdt.fetch() -> list[RawItem]` (source `cbdt`, regulator `CBDT`), plus pure parsers `fiu.parse(html: str) -> list[RawItem]`, `cbdt.parse(html: str) -> list[RawItem]`.

- [ ] **Step 1: Save a real page** of each source's notifications/circulars listing (as seen in the probe) into `tests/fixtures/`. Choose the listing URL from the live site and record it as a constant in the module.
- [ ] **Step 2: Write failing tests**: for each source, `parse(fixture)` returns at least 5 items, each with an `https://` URL, a non-empty title, and a `published` date when the page shows one; `parse("<html></html>")` raises `ValueError("layout changed")` (Review Focus 2).
- [ ] **Step 3: Run** `python -m pytest regs/tests/test_sources_gov.py -v`. Expected: FAIL.
- [ ] **Step 4: Implement** parsers with BeautifulSoup and `fetch()` calling `common.get(LIST_URL)` then `parse`. Extract `number` when the title carries one (F. No., Notification No., Circular No.).
- [ ] **Step 5: Run tests.** Expected: PASS.
- [ ] **Step 6: Live dry run** `python -m pipeline.regs.run --dry-run --only fiu` and `--only cbdt`; confirm printed rows look right.
- [ ] **Step 7: Commit** `git commit -m "feat: FIU-IND and CBDT regulation sources"`

### Task 6: Sources depositories and exchanges

Same shape and steps as Task 5 for: `sources/depositories.py` (`nsdl.fetch()`, `cdsl.fetch()`, regulators `NSDL`, `CDSL`, sources `nsdl`, `cdsl`) and `sources/exchanges.py` (`nse.fetch()`, `bse.fetch()`, regulators `NSE`, `BSE`, sources `nse`, `bse`; circulars relevant to FPIs: custodians, settlement, margin, derivatives). Fixtures `nsdl_list.html`, `cdsl_list.html`, `nse_circulars.json` or html, `bse_notices.html`; tests in `tests/test_sources_market.py`. If the Task 4 probe shows a source unreachable, skip it and note it in the probe results file. NSE/BSE circular lists may be JSON endpoints: use them if the page is script-rendered.

- [ ] Steps 1-7 as in Task 5 (fixtures, failing tests incl. `layout changed` case, implement, pass, live dry run, commit `feat: depository and exchange regulation sources`).

### Task 6b: Source DPIIT Press Notes

Same shape and steps as Task 5 for `sources/dpiit.py` (`dpiit.fetch()`, regulator `DPIIT`, source `dpiit`): FDI Press Notes and Consolidated FDI Policy updates, which cover the Gazette gap. First read `pipeline/collectors/dpiit.py` to reuse its URLs and parsing; fixture `dpiit_list.html`; test in `tests/test_sources_gov.py` incl. the `layout changed` case. Commit `feat: DPIIT press notes regulation source`.

### Task 7: Daily review prompt

**Files:**
- Modify: `pipeline/REVIEW_PROMPT.md` (the `regulation` bullet in step 2 and the "kept regulation items" paragraph, plus the JSON example)

- [ ] **Step 1: Edit the prompt**: change `regulation (source "sebi" or "rbi" only)` to sources `sebi, rbi, ifsca, fiu, cbdt, nsdl, cdsl, nse, bse, dpiit`; add PMLA/AML, tax (s.115AD, 196D, treaty, indirect transfer), G-Sec/VRR/FAR, ODI/P-notes (name them "Offshore derivative instruments"; never confuse with Overseas Direct Investment), depositories and settlement as in-scope examples; require `regulator` to match the source's name; add output fields `topics` (any of `Registration, KYC/AML, Investment limits, Debt routes, FEMA, Tax, Custody & settlement, Derivatives & P-notes, Disclosure, GIFT City, Reporting, Other`), `reg_status` (`unknown` unless the document text itself says it replaces or is replaced, then `superseded`/`amended`; never `current` for a non-verified item), `reg_number` (verbatim from the document or null), `supersedes` hints left to `supersedes_hint`. Keep the rule that summaries are factual, two sentences, no advice.
- [ ] **Step 2: Add** a line telling the reviewer to raise batch to 120 when `pending_total` > 120 (up to 4 batches already allowed).
- [ ] **Step 3: Commit** `git commit -m "docs: widen the daily review to all FPI regulators"`
- [ ] **Step 4: Hand-off (owner action, not automatable):** the owner pastes the updated prompt into the claude.ai scheduled task. Record this in Task 10's checklist.

### Task 8: Regulation tab: badges and filters

**Files:**
- Modify: `site/index.html` (events column list near line 2846; Regulation block ~3081-3140)
- Test: `tests/features.js` (read its existing style first and follow it)

**Interfaces:**
- Produces in the page script: `regBadge(e) -> string` HTML for status/verification: verified (`e.verified_on`) shows "Verified <date>"; otherwise "Auto-reviewed"; `e.reg_status === "superseded"` without `verified_on` shows "Possibly superseded"; `amended` shows "Amended"; `unknown` shows "Status not checked". Topic pills from `e.topics`. New filter state keys `topic`, `status` on `regs`; regulator `<select>` options derived from the data (sorted), not hard-coded; new quick view "Changed this week" (issued in the last 7 days); undated items sort last and show "Undated".

- [ ] **Step 1: Write failing tests** in `tests/features.js` style, with the Supabase `stories` response mocked to include: a verified item, an unverified `superseded` item, an item with `issued_on: null`, an item titled `<img src=x onerror=window.__xss=1>`, an item from regulator `FIU-IND` with topics `["KYC/AML"]`. Assert: unverified superseded row text contains "Possibly superseded" and not plain "Superseded"; verified row contains "Verified"; the undated row shows "Undated" and is last; `window.__xss` is undefined and the title appears as text; the regulator select contains `FIU-IND`; choosing topic `KYC/AML` leaves exactly one row.
- [ ] **Step 2: Run** `cd tests && node features.js`. Expected: new assertions FAIL.
- [ ] **Step 3: Implement** in `renderRegs`/`regMeta`; add `reg_status,topics,verified_on,reg_number` to the events columns list; add a one-line disclaimer under the tab heading ("Not legal advice. Check the official document.").
- [ ] **Step 4: Run** `cd tests && npm test`. Expected: all pass, including a11y (`node a11y.js`) for the new selects.
- [ ] **Step 5: Commit** `git commit -m "feat: status badges and topic filters on the Regulation tab"`

### Task 9: Verified seed set

**Files:**
- Create: `pipeline/regs/seed/fpi_core.json`, `pipeline/regs/seed.py`, `pipeline/regs/tests/test_seed.py`

**Interfaces:**
- Produces `seed.load_rows(path: str) -> list[dict]` (queue-row shape plus `reg_status`, `topics`, `verified_on`, `summary`, already `relevant`) and `python -m pipeline.regs.seed --apply` which upserts them into `events` with `classifier = "manual"`, bypassing review.

- [ ] **Step 1: Write failing tests**: every seed entry has `title`, `regulator`, an `https://` `url` on an official domain, `issued_on` as a valid date, `topics` from the taxonomy in Task 7, `reg_status` in the allowed set, `verified_on` set; no duplicate `dedup_key`; none of the titles start with "FEMA 20(R)" unless `status == "superseded"`.
- [ ] **Step 2: Run.** Expected: FAIL (file missing).
- [ ] **Step 3: Build `fpi_core.json` from official text.** For each instrument in the spec's Seed list (SEBI FPI Regulations 2019 and the FPI Master Circular; FEMA NDI Rules 2019 and Debt Instruments Rules 2019 with FEMA 20(R) only as superseded history; RBI debt-route circulars; PMLA Rules, SEBI AML Master Circular, FIU-IND guidance; Income-tax provisions; SEBI offshore derivative instrument rules; the 2023 FPI group/concentration disclosure circular; Press Note 3 (2020); depositories/DDP rules; IFSCA FPI rules) open the official page, copy the exact title, number and date, and record the URL. Any item whose title, number or date cannot be confirmed from the official page is left out and listed in `seed/UNVERIFIED.md`. Do not fill anything from memory.
- [ ] **Step 4: Implement** `seed.py`; run tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: verified FPI core regulation seed"`

### Task 10: Docs and go-live checklist

**Files:**
- Modify: `README.md` (one table row), `SECRETS.md` (no new secrets; note the two Actions secrets), `pipeline/SOURCES.md` (replace stale "Unverified" rows with the probe results)
- Create: `docs/superpowers/plans/2026-12-09-go-live-checklist.md`

- [ ] **Step 0: Write `docs/superpowers/plans/2026-12-09-source-terms.md`**: for each source, the terms-of-use / reuse position found on its site (quote the clause and link it) or "not found". Flag any that restrict commercial reuse or redistribution. The owner decides before bank use. This is not legal advice.
- [ ] **Step 1: Write the checklist** (owner actions in order): apply migration (done in Task 1); confirm Actions secrets exist; merge to `main`; run `regs_probe`; run `regs_collect` once with `--dry-run` then for real; paste the updated review prompt into the claude.ai task; run the review once by hand; open the Regulation tab and spot-check five items against their official links; run `python -m pipeline.regs.seed --apply`; confirm the stale-source alert by checking the first workflow run summary.
- [ ] **Step 2: Update README and SOURCES.md.**
- [ ] **Step 3: Run** `cd pipeline && python -m pytest regs -v` and `cd tests && npm test`. Expected: all pass.
- [ ] **Step 4: Commit** `git commit -m "docs: regulation library docs and go-live checklist"`

---

## Later (Phase 3, not in this plan)

Supersession graph table and page, human "verify" page that sets `verified_on`, email/RSS alerts, source-health panel on the site.
