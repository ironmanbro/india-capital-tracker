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
| Investor tear sheet | `site/investor-profile.js`, `site/tearsheet.css`; opens at `/investors/<slug>` (the Worker serves the home page for that path) and from a firm profile | Print / Save PDF uses a light-paper print stylesheet. Copy PNG uses `site/vendor/html-to-image.js` (MIT). |
| GLEIF enrichment | `pipeline/gleif_enrich.py` -> `site/data/lei.json` | Exact legal-name matches only, cached on disk, 1 request a second. Run `python pipeline/gleif_enrich.py --from-supabase`, then commit `site/data/lei.json`. Without that file the tear sheet shows "LEI not found". |
| FDI cap and route check | `pipeline/build_fdi_caps.py` -> `site/data/fdi-caps.json`; FDI section of the Flows tab | Rows come from the 2020 Consolidated FDI Policy, each re-checked against the policy text. Add verified later changes under a row's `amendments`. |
| GIFT City fund tracker | GIFT City tab | New fund managers (FMEs) and AIFs from IFSCA's directory. |
| FII vs DII cushion | Markets tab, Flows group | Computed from the NSE FII/DII feed already loaded. |

`tests/offline.js` checks the tear sheet, GIFT tracker and cap check against test-only fixtures (no network): `cd tests && node offline.js`.
