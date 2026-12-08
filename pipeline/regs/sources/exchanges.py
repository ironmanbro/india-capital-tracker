"""NSE circulars (JSON API behind nseindia.com's circulars page) and BSE notices (public RSS feed).

Coverage limits: NSE is the public circulars JSON, latest 60 only (some links are zip archives). BSE is only the
current-day RSS notices (mostly corporate actions); BSE's circulars API returns 403 and is not worked around, and
the feed gives no circular numbers. A BSE run with 0 in-scope items is therefore not evidence of full coverage.
"""
from __future__ import annotations

from urllib.parse import urlsplit
import xml.etree.ElementTree as ET  # stdlib parser: input is one fixed official BSE feed URL, not user input (no defusedxml dependency)
from datetime import datetime
from email.utils import parsedate_to_datetime

from .. import common
from ..common import RawItem

NSE_PAGE = "https://www.nseindia.com/resources/exchange-communication-circulars"
NSE_API = "https://www.nseindia.com/api/circulars"
BSE_RSS = "https://www.bseindia.com/data/xml/notices.xml"
LIMIT = 60
NSE_HOSTS = ("nseindia.com", "nseindia.in")
BSE_HOSTS = ("bseindia.com",)


def _official(url: str, suffixes: tuple[str, ...]) -> bool:
    if not url.startswith("https://"):
        return False
    host = (urlsplit(url).hostname or "").lower()
    return any(host == h or host.endswith("." + h) for h in suffixes)


def parse_nse(payload) -> list[RawItem]:
    try:
        rows = payload["data"]
    except (KeyError, TypeError, IndexError):
        raise ValueError("layout changed")
    if not isinstance(rows, list):
        raise ValueError("layout changed")
    items, seen = [], set()
    for r in rows:
        if not isinstance(r, dict):
            continue
        title = r.get("sub")
        url = r.get("circFilelink")
        if not isinstance(title, str) or not isinstance(url, str):
            continue
        title, url = " ".join(title.split()), url.strip()
        if not title or not _official(url, NSE_HOSTS) or url in seen:
            continue
        seen.add(url)
        try:
            published = datetime.strptime(str(r.get("cirDate") or ""), "%Y%m%d").date()
        except ValueError:
            published = None
        num = r.get("circDisplayNo")
        items.append(RawItem("nse", "NSE", title, url, "", published,
                             num.strip() if isinstance(num, str) and num.strip() else None))
        if len(items) >= LIMIT:
            break
    if not items:
        raise ValueError("layout changed")
    return items


def parse_bse(payload) -> list[RawItem]:
    if not isinstance(payload, (bytes, str)) or not payload:
        raise ValueError("layout changed")
    if isinstance(payload, bytes):
        payload = payload.decode("utf-8-sig", errors="replace")
    try:
        root = ET.fromstring(payload.lstrip("﻿").encode("utf-8"))
    except ET.ParseError:
        raise ValueError("layout changed")
    items, seen = [], set()
    for it in root.iter("item"):
        title = " ".join((it.findtext("title") or "").split())
        url = (it.findtext("link") or "").strip()
        if not title or not _official(url, BSE_HOSTS) or url in seen:
            continue
        seen.add(url)
        try:
            published = parsedate_to_datetime((it.findtext("pubDate") or "").strip()).date()
        except (TypeError, ValueError):
            published = None
        items.append(RawItem("bse", "BSE", title, url, "", published, None))
        if len(items) >= LIMIT:
            break
    if not items:
        raise ValueError("layout changed")
    return items


def fetch_nse() -> list[RawItem]:
    # the API only answers with the session cookie set by the site's own page
    page = common.get(NSE_PAGE)
    if page.status_code != 200:
        raise RuntimeError(f"NSE page HTTP {page.status_code}")
    r = common.get(NSE_API, headers={**common._headers(NSE_API), "Accept": "application/json, text/plain, */*",
                                     "Referer": NSE_PAGE})
    if r.status_code != 200:
        raise RuntimeError(f"NSE circulars API HTTP {r.status_code}")
    try:
        data = r.json()
    except ValueError:
        raise ValueError("layout changed")
    return parse_nse(data)


def fetch_bse() -> list[RawItem]:
    r = common.get(BSE_RSS)
    if r.status_code != 200:
        raise RuntimeError(f"BSE notices feed HTTP {r.status_code}")
    return parse_bse(r.content)
