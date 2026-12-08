"""Shared types for the regulation collectors."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date


@dataclass
class RawItem:
    source: str
    regulator: str
    title: str
    url: str
    summary: str = ""
    published: date | None = None
    number: str | None = None
