# Phase 1: fix trust (design and go-live order)

**Why:** country totals must be right before country pages are built on them. The owner asked for phase 1 on 22 December 2026.

| Problem | Fix |
|---|---|
| Old workers.dev link is dead | Switched back on; `worker.js` answers it with a 301 to the same page on indiancapitaltracker.com |
| USD 27.8bn of bids for the Jio IPO counted as a US investment | The briefing uses the same deal filters as the other pages, and shows completed and agreed apart. Plans are counted, not added up |
| Sellers counted as investors; one deal counted twice; "eyes a stake" counted as agreed | `tidyStory()` and `uniqueDeals()` in `site/index.html`, so every page agrees |
| Exchange deals without a country | The fund's country on SEBI's FPI register, only when no news story names a home country |
| Outbound investment lacks Dec 2025 to Feb 2026 | Rerun the existing `odi` function for those three releases |
| Investors show 0 stakes | The page reads confirmed name links; the list to approve is `docs/name-links-for-review.md` |
| GIFT City contacts are public | Removed from the page, then from public database access. Its own commit, because contacts were published on purpose on 26 October 2026 |

**Approaches considered:** forwarding the old link in the browser (no Worker request, but leaves a second copy of the site for search engines) against a 301 in the Worker (chosen; each home page visit now uses one Worker request from the free daily allowance). Writing the register country into `investor_country` was rejected: it is where a fund is registered, not its owner's home.

## Go-live order
1. Apply `20261223_country_totals.sql`.
2. Call the `odi` function with `?year=2026&skip=8&months=3`. Expect December 2025, January 2026 and February 2026.
3. Merge to `main` (this deploys the site). Check the home page, `/about`, `/investors/temasek`, the GIFT City directory and the old link.
4. Only then apply `20261224_hide_ifsca_contacts.sql`. Cached answers can hold contacts for up to 6 hours after.
5. After the owner approves the list, run the approved SQL in `pipeline/aliases/`.

**Undo:** revert the merge; the contacts migration says how to restore access; delete rows from `entity_group` to drop name links.
