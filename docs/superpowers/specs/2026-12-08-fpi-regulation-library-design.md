# FPI Regulation Library — Design

Date: 2026-12-08. Status: DRAFT, awaiting approval.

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

## Trust rule (decided with user: mix of full-auto and review-queue)
- Auto-publish immediately, badge "Auto-added, not reviewed".
- "Safe facts" (title, date, number, URL, regulator) come verbatim from the source. Never from AI.
- "AI-suggested" fields (topic tags, summary, status, replaces/replaced-by) are shown labelled
  "suggested" until reviewed. A suggested "superseded" shows as "possibly superseded".
- Reviewer (user) approves later in a review page; badge then clears. Reviewed items rank higher.
- Items with no confident FPI relevance are published under "Other / low relevance", not hidden.

## Approaches considered
| | Approach | Verdict |
|---|---|---|
| A | Full auto, no review | Rejected alone: stale/wrong status risk |
| B | Auto-find + review queue before live | Rejected alone: user wants live immediately |
| C | Hand-curated list + alerts | Used only for the seed (below) |
| **A+B mix** | **Auto-publish with unreviewed badge, review later** | **Chosen by user** |

## Source reachability (tested 2026-12-08 from build container)
OK (HTTP 200): SEBI RSS (sebi.gov.in/sebirss.xml), RBI notifications + press RSS, FIU-IND, IFSCA,
CCIL. Redirect: incometaxindia.gov.in (302, follow). NOT reachable from here: NSDL, eGazette.
Reachability from the production job runner (GitHub Actions / Supabase) is unverified: test first.
Existing collectors: pipeline/collectors/sebi.py, rbi.py, cci.py, mca.py, pib.py (reuse).

## Architecture (my calls — builder may adjust)
- Supabase table `regulations` + `regulation_links` (supersedes graph) + `regulation_sources` (registry,
  last-fetch, last-error). Migration in supabase/migrations/.
- Daily collector job (reuse pipeline/collectors pattern): per-source fetcher -> normalise -> dedupe
  on (regulator, number, url) -> insert. One failing source never stops the others; failures logged
  and shown on a small "source health" panel.
- Relevance + tagging: cheap keyword/rule filter first (FPI, foreign portfolio, FEMA, NDI, VRR, FAR,
  PMLA...); AI step only for summary, tags, supersession guess. Rate-limited, cached.
- Site: new Regulation Library page in site/ (extends rules.html; keep rule-diffs before/after cards
  as "key changes"). No build step, matching current deploy.
- Be polite: respect robots/ToS, 1 req/s, cache, identify user-agent.

## Seed (hand-written, reviewed from day 1)
Core FPI instruments: SEBI (FPI) Regulations 2019, SEBI FPI Master Circular, FEMA 20(R)/NDI Rules 2019,
RBI Master Direction on debt (VRR/FAR/G-Sec), PMLA Rules + SEBI AML Master Circular, relevant Income-tax
provisions. Each verified against official text with link. Exact list to be fixed in the plan.

## Phasing
1. Prove source access + schema + SEBI/RBI auto-ingest + basic list page (live).
2. Add FIU, IFSCA, CCIL, CBDT, exchanges; tagging; search/filters; changed-this-week.
3. Review page, supersession graph, source-health panel, email/RSS alerts.

## Left to builder
Table column details, AI prompt wording, tag taxonomy, UI layout, scheduling (cron cadence),
NSDL/CDSL/eGazette access route.

## Open risks
- Production runner may be blocked by SEBI/RBI even though this container is not.
- AI status guesses can be wrong; mitigated by labels, not eliminated.
- Source licensing/ToS not reviewed.
