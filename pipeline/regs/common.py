"""Shared types for the regulation collectors."""
from __future__ import annotations

from dataclasses import dataclass
import time
from datetime import date
from urllib.parse import urlsplit

import requests


@dataclass
class RawItem:
    source: str
    regulator: str
    title: str
    url: str
    summary: str = ""
    published: date | None = None
    number: str | None = None


_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
       "Chrome/124.0.0.0 Safari/537.36")
_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
_MIN_GAP = 1.0
_TRIES = 4
_RETRY_STATUS = (429, 500, 502, 503, 504)
_session = requests.Session()
_last = 0.0


def _headers(url: str) -> dict:
    # RBI's RSS feed rejects a browser user-agent (see supabase/functions/regs/index.ts)
    host = (urlsplit(url).hostname or "").lower()
    if (host == "rbi.org.in" or host.endswith(".rbi.org.in")) and "rss" in url.lower():
        return {"User-Agent": "regs-collector", "Accept": "*/*"}
    return {"User-Agent": _UA, "Accept": _ACCEPT}


def get(url: str, *, timeout: int = 30, **kw) -> requests.Response:
    """Polite GET: ~1 request/second overall, 4 tries (2/4/8 s backoff). HTTP errors are returned, network errors raise."""
    global _last
    kw["headers"] = {**_headers(url), **(kw.get("headers") or {})}  # custom headers add to, not replace, the defaults
    for attempt in range(_TRIES):
        wait = _MIN_GAP - (time.monotonic() - _last)
        if wait > 0:
            time.sleep(wait)
        _last = time.monotonic()
        try:
            r = _session.get(url, timeout=timeout, **kw)
        except requests.RequestException:
            if attempt == _TRIES - 1:
                raise
        else:
            if r.status_code not in _RETRY_STATUS or attempt == _TRIES - 1:
                return r
        time.sleep(2 ** (attempt + 1))
