# Market context data

`site/data/macro.js` feeds the "Market context" panels on the Flows tab (rupee forward premia, India ETFs, US 10-year yield,
dollar index, India VIX). The workflow `.github/workflows/refresh_market_data.yml` rebuilds it after each data load (and daily at
10:00 am IST as a fallback) with `python pipeline/site_v2/build_all.py --only macro --out site/data`, keeps the result only if the
data really changed (`keep_if_changed.py`), and commits it to `main`. If a fetch or check fails the job fails and the file keeps its last good data.

The old `/v2` pages were removed. The other builders in this folder (`build_data`, `build_deals`, `build_inv`, `build_reg`, `build_regs`)
and the deal-quality modules are kept for reference but nothing runs them.
