# Unfinished: Phase 1 of the search, security and speed plan
Nothing here has run yet. Remove this folder before merging.
1. `python wip/split.py`: moves inline code to app.css, app.js, extras.js. Then fix tests/dedupe.js, tests/usage.js and pipeline/gleif_enrich.py, which read index.html for that code; add the new files to the sw.js shell and raise its cache version.
2. `python wip/worker_patch.py`: per-page titles, 301s and 404s in worker.js.
3. index.html: let applyUrl/syncUrl read and write /countries/x and /sectors/x; extend the inline tear-wait script to those paths, let the waiting screen scroll, and remove it when country.js/sector.js have drawn.
4. wrangler.jsonc: "/countries" becomes a static page (take it out of run_worker_first), set not_found_handling to 404-page.
5. Run pipeline/pages/build_pages.js (untested), check the output, add it to the daily refresh job.
6. Fix canonicals ending in .html, link the A-Z pages, add home structured data, style .az and .cols, update tests/lib.js and tests/worker.js.
Baseline before changes: every test passed except a11y, which hit the 280 s limit without finishing.
