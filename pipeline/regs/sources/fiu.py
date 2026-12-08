"""FIU-IND "What's New" notices (fiuindia.gov.in; the www. host answers a WAF reject stub, the bare host serves the page)."""
from __future__ import annotations

from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from .. import common
from ..common import RawItem

LIST_URL = "https://fiuindia.gov.in/files/misc/archive.html"
_HOSTS = ("fiuindia.gov.in",)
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
    pane = soup.find(id="whatsnew")
    if pane is None:
        raise ValueError("layout changed")
    items, seen = [], set()
    for li in pane.find_all("li"):
        a = li.find("a", href=True)
        if a is None:
            continue
        url = urljoin(LIST_URL, a["href"].strip())  # the page's own href, only made absolute
        title = " ".join(a.get_text(" ", strip=True).split())
        if not title or not _official(url) or url in seen:
            continue
        seen.add(url)
        items.append(RawItem("fiu", "FIU-IND", title, url, "", None, None))
    if not items:
        raise ValueError("layout changed")
    return items[:_LIMIT]


def fetch() -> list[RawItem]:
    r = common.get(LIST_URL)
    if r.status_code != 200:
        raise RuntimeError(f"FIU-IND listing HTTP {r.status_code}")
    return parse(r.text)
