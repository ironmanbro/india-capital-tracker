"""Registry of collectors. Later tasks import their modules here and add to SOURCES."""
from __future__ import annotations

from typing import Callable

from ..common import RawItem

SOURCES: dict[str, Callable[[], list[RawItem]]] = {}
