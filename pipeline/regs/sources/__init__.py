"""Registry of collectors. Later tasks import their modules here and add to SOURCES."""
from __future__ import annotations

from typing import Callable

from ..common import RawItem

from . import cbdt, dpiit, exchanges, fiu

SOURCES: dict[str, Callable[[], list[RawItem]]] = {"dpiit": dpiit.fetch, "nse": exchanges.fetch_nse,
                                                "bse": exchanges.fetch_bse,
                                                "fiu": fiu.fetch, "cbdt": cbdt.fetch}

# Sources whose terms of use restrict automated collection: skipped unless REGS_ENABLE names them
# (comma list, e.g. REGS_ENABLE=nse,fiu). See docs/superpowers/plans/2026-12-09-source-terms.md.
DISABLED_BY_DEFAULT: frozenset[str] = frozenset({"nse", "fiu"})

# Days without a successful run that found items before a source counts as stale. Slow-moving sources get longer
# thresholds: DPIIT issues press notes a few times a year, CBDT lists about ten items in total, BSE's feed is current-day.
STALE_DAYS_DEFAULT = 3
STALE_DAYS: dict[str, int] = {"dpiit": 30, "bse": 7, "cbdt": 14}

# Honest coverage limits, printed by run.py so a quiet source is not mistaken for full coverage.
SOURCE_NOTES: dict[str, str] = {
    "bse": "Current-day RSS notices only; BSE's circulars API returns 403 and is not worked around; no circular numbers.",
    "nse": "DISABLED BY DEFAULT (NSE terms of use prohibit automated collection; opt in with REGS_ENABLE=nse). Public circulars JSON, latest 60 only; some links are zip archives.",
    "dpiit": "Press notes and yearly compilation PDFs from the orders-and-notices category; Consolidated FDI Policy circulars are NOT covered.",
    "fiu": "DISABLED BY DEFAULT (FIU-IND terms restrict commercial use; opt in with REGS_ENABLE=fiu). 'What's New' notice page only (tenders, vacancies, NBFC non-compliance lists, MoUs); no publication dates; PMLA rules and circulars/guidelines are not listed anywhere crawlable; www.fiuindia.gov.in returns a WAF reject, only the bare host is used.",
    "cbdt": "Latest-news items on incometax.gov.in (about 10 recent, mostly notifications); incometaxindia.gov.in is bot-blocked so the full notifications/circulars database is NOT covered; titles are the portal's summaries, not official notification titles.",
}
