# One-pagers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every investor has a ready, dated one-pager; signed-in users see research briefs.

**Architecture:** Extend the existing tear sheet (`site/investor-profile.js`, `/investors/<slug>`). Members read briefs only through security definer functions. Background research reuses the request queue and the locked worker on the owner's PC.

**Tech Stack:** Plain JS (no build step), Supabase Postgres, Playwright tests in `tests/`, PowerShell worker in `Technology-AI/research-queue/`.

**Spec:** `2026-12-14-onepagers-design.md` (same folder as this plan; Task 1 copies both into `docs/superpowers/`).

## Global Constraints
- Work in a new git worktree off `origin/main`; other sessions edit this repo.
- Zero extra cost: no new paid service, no new dependency.
- Members never receive `talking_points`, requester ids or emails. Signed-out visitors receive no brief.
- Never on the page: owner notes, contacts, phones, emails, custody leads, who asked for what.
- No research on individuals. If unsure whether a holder is a firm, skip it.
- Join data only on exact key (`invKey`) or a confirmed alias. No fuzzy matching.
- Migrations are applied to the live project only after the owner says yes, each with a rollback in `supabase/rollback/` and a smoke test in `supabase/tests/` that ends in `rollback`.
- Do not deploy or push without the owner's yes.

## Review Focus
1. Two different firms whose names give the same key or slug: page must not show the other firm's brief (lookup by key first, slug only when key is null).
2. Brief with a section missing or `related` absent: page renders "Not found", no script error.
3. Sign-in token rejected (seen on 2026-12-14): tear sheet still renders, without the brief.
4. Source with no date: section shows "No date", never today's date.
5. Hidden brief: disappears for members and from the list.

---

### Task 1: Briefs for all signed-in users
**Files:** Create `supabase/migrations/20261220_brief_for_members.sql`, matching `_down.sql` in `supabase/rollback/`, `supabase/tests/brief_for_members.sql`; also add `supabase/migrations/20261221_research_worker.sql` (copy of `research-queue/worker_access.sql` without the key insert; already live). Modify `site/research-brief.js` (`load`).

**Interfaces (produces):**
- `public.investor_brief(p_key text, p_slug text) returns jsonb` : `{holder_key, slug, name, brief, checked, researched_at}` or null. `brief` minus `talking_points`. Matches `holder_key = p_key`; uses `slug = p_slug` only when `p_key` is null. Raises `22023` without `auth.jwt()->>'sub'`. Granted to `authenticated` only.
- `public.brief_index() returns jsonb` : `[{holder_key, slug, name, researched_at}]`, newest first. Same grant and sign-in rule.
- Column `investor_briefs.hidden boolean not null default false`; both functions skip hidden rows.

- [ ] Write the smoke test: a second user (`user_test_b`, who never asked) gets the brief; `out->'brief' ? 'talking_points'` is false; no sub claim raises; hidden row returns null and is absent from `brief_index()`; `has_function_privilege('anon', 'public.investor_brief(text,text)', 'execute')` is false.
- [ ] Run it (inside the migration's transaction, on approval) and see it fail before the functions exist.
- [ ] Write migration and rollback.
- [ ] Ask the owner, apply, run the smoke test: passes.
- [ ] `load(key, slug)` for members calls `rpc("investor_brief", {p_key: key, p_slug: slug})`, keeping the `catch` that returns null.
- [ ] Owner-only "Hide brief" button beside the research date, saving `hidden` the same way the checked mark is saved. Confirm the update permission covers the column.
- [ ] Extend `tests/onepager.js`: member view has no "Talking points"; a 401 from `investor_brief` leaves the sheet rendered. Run `cd tests; node onepager.js` → `one-pager test passed`.
- [ ] Commit.

### Task 2: Last updated per section
**Files:** Modify `site/investor-profile.js` (`profile`, `html`), `site/tearsheet.css`, `tests/onepager.js`.

**Interfaces (produces):** `profile(key).updated = {holdings, deals, fpi}` as `YYYY-MM-DD` or null: newest `period_end` shown; newest deal `date`; FPI register `last_seen` (add to the registry select in `index.html` if absent). The brief keeps its own `researched_at` line.

- [ ] Test: holdings dated 120 and 20 days ago → holdings heading shows the 20-day date; no deals → "No date", and no today's date on the sheet's sections.
- [ ] Run, fail. Add the date to the three section headings. Run, pass. Commit.

### Task 3: One-pagers list and links
**Files:** Modify `site/index.html` (`drawPagers`, `#tab-onepager`, `renderInvestors`, dossier button `#firm-tear`), `tests/onepager.js`.

**Interfaces (consumes):** `brief_index()` from Task 1.

Already present: profile list → dossier → `#firm-tear` → tear sheet; search box on My one-pager.

- [ ] Test: with `brief_index` stubbed to one row, that investor's card and profile row show "Researched DD-MM-YYYY"; a second stubbed row not in site data appears under "Researched" and opens `/investors/<slug>`; every dossier of a test investor shows `#firm-tear`.
- [ ] Run, fail. Add a "Researched" group on My one-pager and the badge on profile rows, loaded once per session. Run, pass.
- [ ] Run `cd tests; npm test` → all pass. Commit.

### Task 4: More data on the sheet (one dataset per commit)
**Files:** Modify `site/investor-profile.js`, `tests/onepager.js`.

The sheet already has stakes, deals (news and filings), FPI register, IFSCA, GLEIF, profile facts, co-investors.

- [ ] List the site datasets not on the sheet (start with `odi_deals`, `feed_records` bulk/block deals not already in `events`), and show the owner the list with match rule per dataset. Owner picks.
- [ ] Per picked dataset: test that an exact-key row appears with its source date and a similar but different name does not; implement; run; commit.

### Task 5: Background research
**Files:** Create `supabase/migrations/20261222_auto_research.sql` (+ rollback, smoke test), `research-queue/build_candidates.js`; modify `research-queue/check_queue.ps1`.

**Interfaces (produces):**
- `candidates.json`: `[{"name","key","slug"}]`, built by loading the site in Playwright (`tests/node_modules`) so `key` and `slug` come from the site's own `invKey` and `ictInvestor.slugOf`. Only holders whose shareholding category starts with "Foreign portfolio", "Foreign Portfolio", "Foreign company", "Foreign Companies" or "Foreign direct"/"Foreign Direct". Ordered by listed stakes, then deal count. Names must pass `^[[:alnum:] .,&()'/-]{2,80}$`.
- `research_worker` action `'enqueue'`, `p_data = {name, key, slug}`, returns `true`/`false`. Inserts a queued row with `note = 'auto'` only if: nothing is queued, fewer than 5 auto rows today, no brief for `key` newer than 90 days, no request for `key` failed in the last 90 days.

Note: `apply_brief` and `fail_brief` overwrite `note`, so add `research_requests.auto boolean not null default false` and count that, not `note`.

- [ ] Smoke test each of the four refusals and one acceptance. Migration; owner approves; test passes.
- [ ] Build script; check 20 random entries are firms, not people. Owner looks at the list before first use.
- [ ] Worker: when `research_waiting` is 0, offer candidates in order until one returns `true` or all refuse, then research as usual. A user request therefore waits behind at most one auto item.
- [ ] Test with fake `claude` and `Invoke-Rpc` as before: user request present → no enqueue; empty → one enqueue. Commit.

---

### Task 6: Funds, strategy, GIFT City, one-page print
**Files:** Create `supabase/migrations/20261223_brief_funds_strategy.sql` (+ rollback, smoke test). Modify `site/research-brief.js`, `site/investor-profile.js`, `site/tearsheet.css`, `tests/onepager.js`, `pipeline/BRIEF_PROMPT.md` (copy to `research-queue/` only after the migration is live).

**Interfaces (produces):** brief keys `funds: [{fund, closed_year, raised, stage, url, as_of}]` and `strategy: {deal_size, control, style, sectors}` (each `{value, url, as_of}`).

- [ ] Test, fail, implement: missing key → "Not researched yet"; empty → "Not found"; GIFT City "Yes" / "No match in IFSCA list" with list date, "Not checked" on a failed lookup; print is one A4 page on a full sheet.
- [ ] Nothing about bank balances, customers or salary data. No photos.
- [ ] Ask the owner, apply the migration, run its smoke test, then push.
