"""Access probe: python -m pipeline.regs.probe  (prints a markdown table url | status | bytes | seconds).

Official public pages only, ~1 request/second. Never raises: a network failure shows as status "ERR <type>".
"""
from __future__ import annotations

import time

try:
    from .common import get
except ImportError:  # run as a plain script: python pipeline/regs/probe.py
    import os
    import sys
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    from pipeline.regs.common import get

TARGETS = [
    "https://www.sebi.gov.in/sebirss.xml",
    "https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=1&ssid=7&smid=0",
    "https://www.rbi.org.in/notifications_rss.xml",
    "https://www.rbi.org.in/Scripts/NotificationUser.aspx",
    "https://www.fiuindia.gov.in/",
    "https://ifsca.gov.in/",
    "https://incometaxindia.gov.in/",
    "https://www.nsdl.co.in/",
    "https://www.cdslindia.com/",
    "https://www.nseindia.com/resources/exchange-communication-circulars",
    "https://www.bseindia.com/markets/MarketInfo/NoticesCirculars.aspx",
    "https://www.ccilindia.com/",
    "https://www.dpiit.gov.in/",
]


def probe(url: str) -> tuple[str, int, float]:
    t = time.monotonic()
    try:
        r = get(url, timeout=30)
        return str(r.status_code), len(r.content), time.monotonic() - t
    except Exception as e:  # never raise from the probe
        return f"ERR {type(e).__name__}", 0, time.monotonic() - t


def main() -> int:
    print("| url | status | bytes | seconds |\n|---|---|---|---|")
    for u in TARGETS:
        status, n, secs = probe(u)
        print(f"| {u} | {status} | {n} | {secs:.1f} |", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
