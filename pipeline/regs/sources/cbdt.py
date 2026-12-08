"""CBDT notifications via the 'Latest News' listing on incometax.gov.in (the www.incometaxindia.gov.in site is bot-blocked)."""
from __future__ import annotations

import re
from datetime import datetime
from urllib.parse import urlsplit

from bs4 import BeautifulSoup

from .. import common
from ..common import RawItem

LIST_URL = "https://www.incometax.gov.in/iec/foportal/latest-news"
_HOSTS = ("incometax.gov.in", "incometaxindia.gov.in")
_NUM = re.compile(r"(?:Notification|Circular)\s+No\.?\s*\d+/\d{4}", re.I)
_LIMIT = 60


def _official(url: str) -> bool:
    if not url.startswith("https://"):
        return False
    host = (urlsplit(url).hostname or "").lower()
    return any(host == h or host.endswith("." + h) for h in _HOSTS)


def parse(html) -> list[RawItem]:
    if not isinstance(html, str) or not html.strip():
        raise ValueError("layout changed")
    soup = BeautifulSoup(html, "html.parser")
    items, seen = [], set()
    for row in soup.select(".view-content .views-row"):
        a = row.find("a", href=True)
        p = row.find("p")
        if a is None or p is None:
            continue
        url = a["href"].strip()
        a.extract()
        title = " ".join(p.get_text(" ", strip=True).split())
        if not title or not _official(url) or url in seen:
            continue
        seen.add(url)
        d = row.select_one(".up-date")
        try:
            published = datetime.strptime(d.get_text(strip=True), "%d-%b-%Y").date() if d else None
        except ValueError:
            published = None
        m = _NUM.search(title)
        items.append(RawItem("cbdt", "CBDT", title, url, "", published, m.group(0) if m else None))
    if not items:
        raise ValueError("layout changed")
    return items[:_LIMIT]


def fetch() -> list[RawItem]:
    r = common.get(LIST_URL)
    if r.status_code != 200:
        raise RuntimeError(f"CBDT listing HTTP {r.status_code}")
    return parse(r.text)
