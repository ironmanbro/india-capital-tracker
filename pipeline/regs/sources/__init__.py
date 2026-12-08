"""Registry of collectors. Later tasks import their modules here and add to SOURCES."""
from __future__ import annotations

from typing import Callable

from ..common import RawItem

from . import dpiit, exchanges

SOURCES: dict[str, Callable[[], list[RawItem]]] = {"dpiit": dpiit.fetch, "nse": exchanges.fetch_nse,
                                                "bse": exchanges.fetch_bse}

# Honest coverage limits, printed by run.py so a quiet source is not mistaken for full coverage.
SOURCE_NOTES: dict[str, str] = {
    "bse": "Current-day RSS notices only; BSE's circulars API returns 403 and is not worked around; no circular numbers.",
    "nse": "Public circulars JSON, latest 60 only; some links are zip archives.",
    "dpiit": "Press notes and yearly compilation PDFs from the orders-and-notices category; Consolidated FDI Policy circulars are NOT covered.",
}
