"""Registry of collectors. Later tasks import their modules here and add to SOURCES."""
from __future__ import annotations

from typing import Callable

from ..common import RawItem

from . import dpiit

SOURCES: dict[str, Callable[[], list[RawItem]]] = {"dpiit": dpiit.fetch}
