# Indian Capital Tracker

A live feed of foreign money moving into and out of India: investments, exits,
offshore and GIFT City fund launches, and funds changing jurisdiction.

Built by [Kishan Singhania](https://www.linkedin.com/in/kishansinghania/).

## Layout

| Folder | What it is |
|---|---|
| `site/` | The public website. Cloudflare publishes this folder on every push to `main` (see `wrangler.jsonc`). |
| `supabase/functions/ingest/` | The collector that runs every hour: Google News searches and NSE bulk/block deal files. |
| `claude-dashboard/` | The private dashboard page. |

## Deploying

- **Website:** push to `main`; Cloudflare deploys `site/` automatically (no build step). `wrangler.jsonc` limits what is published to that folder.
- **Collector:** deployed to Supabase as the `ingest` edge function.

## Tools added in November 2026

| What | Where | Notes |
|---|---|---|
| Company page | `site/company.js`; opens at `/companies/<slug>` in the investor tear sheet's frame | Groups names by NSE symbol, then by name. Known short names are listed at the top of the file; confirmed company aliases in `entity_alias` are used too. |
| Investor tear sheet | `site/investor-profile.js`, `site/tearsheet.css`; opens at `/investors/<slug>` (the Worker serves the home page for that path) and from a firm profile | Print / Save PDF uses a light-paper print stylesheet. Copy PNG uses `site/vendor/html-to-image.js` (MIT). |
| GLEIF enrichment | `pipeline/gleif_enrich.py` -> `site/data/lei.json` | Exact legal-name matches only, cached on disk, 1 request a second. Run `python pipeline/gleif_enrich.py --from-supabase`, then commit `site/data/lei.json`. Without that file the tear sheet shows "LEI not found". |
| FDI cap and route check | `pipeline/build_fdi_caps.py` -> `site/data/fdi-caps.json`; FDI section of the Flows tab | Rows come from the 2020 Consolidated FDI Policy, each re-checked against the policy text. Add verified later changes under a row's `amendments`. |
| Before vs after cards | `site/data/rule-diffs.json`; Regulation tab | Old rule next to new rule for major SEBI/RBI changes, each written from the official text with links. To add one, read the amending instrument, put the old and new wording in a new card, and add the sources. |
| Sector rotation heatmap | Markets tab (Holdings); `pipeline/collectors/sector.py` | Needs three NSDL fortnightly reports. The collector now keeps up to 14 fortnights (`fpi_sector_hist`) and fetches the newest report instead of a fixed date. Hidden until the data exists. |
| GIFT City fund tracker | GIFT City tab | New fund managers (FMEs) and AIFs from IFSCA's directory. |
| FII vs DII cushion | Markets tab, Flows group | Computed from the NSE FII/DII feed already loaded. |

## Tools added in December 2026

| What | Where | Notes |
|---|---|---|
| Investor research brief | Research box on the Investors tab (owner only); `site/research-brief.js`; database in `supabase/migrations/20261211_research_brief.sql`; task prompt `pipeline/BRIEF_PROMPT.md` | A Claude scheduled task researches queued names and the tear sheet shows the result, each fact with its source. Only the owner can see it. |
| FPI regulation library | Collectors in `pipeline/regs/` (sources in `pipeline/regs/sources/`, seed in `pipeline/regs/seed/`); database changes in `supabase/migrations/20261209_regulation_library.sql` (undo: `supabase/rollback/`); Regulation tab in `site/index.html`; workflows `.github/workflows/regs_probe.yml` and `regs_collect.yml`; daily review prompt `pipeline/REVIEW_PROMPT.md` | Collected documents appear after the daily automated review, labelled "Auto-reviewed"; only seed rows are "Verified". The NSE and FIU-IND collectors are off by default (terms of use; opt in with `REGS_ENABLE=nse,fiu`). Coverage is partial and stated per source, so do not claim every circular. Not legal advice. Docs: [spec](docs/superpowers/specs/2026-12-08-fpi-regulation-library-design.md), [plan](docs/superpowers/plans/2026-12-09-fpi-regulation-library.md), [go-live checklist](docs/superpowers/plans/2026-12-09-go-live-checklist.md), [source terms](docs/superpowers/plans/2026-12-09-source-terms.md). |

`tests/offline.js` checks the tear sheet, GIFT tracker, cap check, before/after cards and heatmap against test-only fixtures (no network, under the production CSP): `cd tests && node offline.js`. `node worker.js` tests the Worker route.
