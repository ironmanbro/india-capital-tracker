# Source registry

Dev-container probe: 2026-12-08, `python -m pipeline.regs.probe`, behind an outbound proxy, no blocks bypassed. Full table and notes: `docs/superpowers/plans/2026-12-09-probe-results.md`. GitHub Actions result: pending, owner runs `regs_probe` (see `docs/superpowers/plans/2026-12-09-go-live-checklist.md`) and adds it here. A status below says only that the URL answered (or not) from the container; it does not show that the data is complete or that a collector for it exists. What each registered collector covers is in `SOURCE_NOTES` in `pipeline/regs/sources/__init__.py`.

| Source | URL probed | Status (dev container, 2026-12-08) | Actions result |
|---|---|---|---|
| SEBI RSS | https://www.sebi.gov.in/sebirss.xml | 200 (17 KB) | pending: owner runs regs_probe |
| SEBI circulars listing | https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=1&ssid=7&smid=0 | 200 (46 KB) | pending |
| RBI notifications RSS | https://www.rbi.org.in/notifications_rss.xml | 200 (159 KB) | pending |
| RBI notifications page | https://www.rbi.org.in/Scripts/NotificationUser.aspx | 200 (135 KB) | pending |
| FIU-IND | https://www.fiuindia.gov.in/ | 200 but only 247 bytes (a "Request Rejected" firewall page); the collector uses the bare host fiuindia.gov.in | pending |
| IFSCA | https://ifsca.gov.in/ | 200 (125 KB) | pending |
| Income-tax Department (notifications database) | https://incometaxindia.gov.in/ | 403 (not worked around) | pending |
| NSDL | https://www.nsdl.co.in/ | SSL error (verification not disabled) | pending |
| CDSL | https://www.cdslindia.com/ | 403 (not worked around) | pending |
| NSE circulars page | https://www.nseindia.com/resources/exchange-communication-circulars | 200 (333 KB) | pending |
| BSE notices page | https://www.bseindia.com/markets/MarketInfo/NoticesCirculars.aspx | 200 (17 KB) | pending |
| CCIL | https://www.ccilindia.com/ | 200 (325 KB) | pending |
| DPIIT | https://www.dpiit.gov.in/ | 200 (8 KB) | pending |

Not in the probe and not verified: CCI, EDGAR, the NSE shareholding master endpoints and the BSE shareholding endpoints from the October 2026 sandbox test (`pipeline/bse_master.py` is a tested interface only and stays disabled until a BSE endpoint and licence are verified). The existing repo ingests NSE shareholding RSS into the `shareholdings` table (Supabase `ingest/shp.ts`).

Terms-of-use ruling: the NSE and FIU-IND collectors are DISABLED BY DEFAULT in `pipeline/regs/run.py` (NSE prohibits automated collection; FIU-IND restricts commercial use). They run only when the environment variable `REGS_ENABLE` lists them (`REGS_ENABLE=nse,fiu`); disabled sources print "disabled (terms of use; set REGS_ENABLE=nse,fiu)" and are not counted as failed or stale. The owner decides whether to enable them.

Licensing: NSE/BSE storage and redistribution terms and every regulator's terms of use have NOT been legally reviewed. A factual extraction of what each site says is in `docs/superpowers/plans/2026-12-09-source-terms.md` (not legal advice); the owner must decide before commercial or bank use.
