"""Registry of collectors. Later tasks import their modules here and add to SOURCES."""
from __future__ import annotations

from typing import Callable

from ..common import RawItem

from . import dpiit, exchanges

SOURCES: dict[str, Callable[[], list[RawItem]]] = {"dpiit": dpiit.fetch, "nse": exchanges.fetch_nse,
                                                "bse": exchanges.fetch_bse}
