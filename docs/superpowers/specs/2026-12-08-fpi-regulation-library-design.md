# FPI Regulation Library — Design

Date: 2026-12-08. Status: DRAFT v2 (after independent review + owner answers), awaiting approval.

## Intent
One public page inside Indian Capital Tracker that holds every rule, circular, notification and
FAQ that applies to a Foreign Portfolio Investor (FPI), so users stop checking SEBI, RBI, FIU-IND,
IFSCA, CBDT, depositories and CCIL by hand. Audience: everyone (public). Automation is required.

## Goals
- Cover all FPI-relevant areas: registration/eligibility (SEBI FPI Regs 2019 + master circular),
  KYC/beneficial ownership, investment limits and caps, FEMA (NDI Rules, RBI Master Directions),
  debt routes (VRR, FAR/G-Sec, general route, corporate bonds, ARR), PMLA/FIU-IND, tax (CBDT,
  treaty, capital gains), custodians/depositories (NSDL/CDSL), exchange rules (NSE/BSE), GIFT City.
- New items appear on the site the same day, with no manual step (auto-publish).
- Every item has: title, regulator, circular/notification no., date, official link, topic tags,
  status (current / amended / superseded / unknown), "replaces / replaced by" links.
- Search, filters (regulator, topic, status, date), and a "changed this week" feed.

## Non-goals
- No legal advice. No paid APIs or feeds (free sources only).
- No full-text PDF mirror in v1 (link to official source; store short summary only).
- No user accounts.

## Anti-goals (failure even if it works)
- A superseded rule shown as current with no warning.
- AI-invented circular numbers, dates, or links.
- Bot scraping that gets the site IP-blocked by a regulator.

## Owner decisions (2026-12-08)
1. Review model: items are collected daily and go live at once. An automated daily review (the existing
   LLM review in the `regs` function) then checks each new item and fills summary/tags/status. A human
   spot-check is optional and later. No item waits for review before appearing.
2. Access: do what it takes to read official public pages within limits (see Access policy).
3. "Same day" is enough. Cloudflare edge cache of ~2 min is accepted.

## Trust rule
- Go live at once with badge "Auto-added, not yet reviewed". After the daily review the badge becomes
  "Auto-reviewed". Human-confirmed items get "Verified" + a "last verified" date.
- Verbatim source facts only for: title, date, number, URL, regulator. Never AI-written.
- AI-written fields (summary, topics, status, replaces/replaced-by) are labelled "suggested".
- Status defaults to **unknown**, not current. Supersession is found by rules first (text such as
  "rescinded", "in supersession of", same circular family); AI only suggests beyond that. Shown as
  "possibly superseded" until verified.
- Every item has a disclaimer and a "report an error" link. Not legal advice.
- Low-relevance items are shown under "Other", not hidden.

## Access policy (limit on "whatever it takes")
- Allowed: official RSS, listing pages, archives; browser-style User-Agent where the site rejects
  plain bots (RBI does); low rate (about 1 request/second), caching, retries with back-off.
- Not allowed: bypassing CAPTCHAs, login walls, IP-block evasion, or ignoring a site's explicit
  prohibition. If a source blocks us, fall back to its RSS, archive page, or the official email alert,
  and show the gap on a source-health panel.
- Phase-1 exit test: each source must work from the real production runner (Supabase edge /
  GitHub Actions), not only from a dev container. Alert if a source gives zero new items for N days.

## Approaches considered
| | Approach | Verdict |
|---|---|---|
| A | Full auto, no review | Rejected alone: stale/wrong status risk |
| B | Auto-find + human review before live | Rejected alone: owner wants live at once |
| C | Hand-curated list + alerts | Used only for the seed |
| **A+B mix** | **Auto-publish, automated daily review, human later** | **Chosen by owner** |
| Pipeline | New Python pipeline / new tables | Rejected (reviewer): repo already has the machinery |

## Architecture (revised: build on what exists)
- Extend existing Supabase edge functions `regs`, `ifsca-regs`, `ccil-fpi` and pg_cron (hourly RSS, daily
  archive). Add new sources the same way (FIU-IND, CBDT, depositories, exchanges, GIFT City).
- Reuse `events`/`stories` rows (event_type=regulation; regulator, instruments[], doc_type, issued_on,
  effective_on, reg_doc_id). Add only: a review status column (unreviewed / auto-reviewed / verified),
  `verified_on`, and a small `regulation_links` table (supersedes graph). New migration in
  supabase/migrations/; check RLS and the Worker `/sb/*` allow-list for any new table.
- Change `regs` so items appear before the daily review (today they wait for it).
- LLM: reuse classify path but with its own daily cap, separate from the deal-news cap
  (LLM_DAILY_CAP=300 is shared today and could be starved).
- Site: one read path. Extend `site/rules.html` (live Supabase read) with filters, search, status badges,
  "changed this week". Decide whether `build_regs.py`/`regs.js` stays; it fails the build under 100 rows,
  so a bad ingest must not break the deploy (make it warn, not fail, or retire it).
- Link hand-written `rule-diffs.json` cards to library items by id.

## Seed (hand-written, verified against official text, shown as Verified)
SEBI (FPI) Regulations 2019 and the SEBI Master Circular for FPIs; FEMA (Non-debt Instruments) Rules 2019
and FEMA (Debt Instruments) Rules 2019 (FEMA 20(R) only as superseded history); RBI circulars/directions on
debt routes (VRR, FAR, G-Sec, general route, corporate bond limits); PMLA Rules + SEBI AML Master Circular +
FIU-IND guidance; Income-tax provisions for FPIs (s.115AD, s.196D, treaty/DTAA, indirect transfer, GAAR);
SEBI ODI/P-note rules (not Overseas Direct Investment, avoid the name clash); FPI group/concentration
disclosure circular (2023); Press Note 3 (2020); depositories/DDP rules; IFSCA/GIFT City FPI rules.
Exact titles, numbers and dates are filled during the plan from official sources. Unverified = not listed.

## Phasing
1. Prove production access; make `regs` publish-first; add review status; list page live (SEBI + RBI).
2. Add FIU, IFSCA, CCIL, CBDT, exchanges, depositories; tags, filters, search, changed-this-week; seed.
3. Supersession graph, source-health panel, human verify page, email/RSS alerts.

## Left to builder
Column details, LLM prompt wording, tag taxonomy (reuse instruments[] plus ~12 topics), UI layout,
cadence, NSDL/CDSL/eGazette route (not reachable from dev container).

## Open risks
- Production runner may be blocked by SEBI/RBI. Mitigation: access policy + fallbacks + health alerts.
- AI status guesses can be wrong. Mitigation: defaults, labels, rule-first supersession, disclaimer.
- Source licensing/ToS not reviewed. Owner to confirm.
- Nobody is committed to human review cadence; automated review is the baseline.
