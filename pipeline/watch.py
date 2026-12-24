#!/usr/bin/env python3
"""Watches the live site from outside, with public addresses only. Any problem ends the run as failed, and GitHub then emails the owner.
Usage: python3 pipeline/watch.py   (.github/workflows/watch.yml runs it every six hours)"""
import json, re, sys, time, urllib.error, urllib.request
from datetime import datetime, timedelta, timezone

SITE = "https://indiancapitaltracker.com"
# Longest normal gap in hours for each source; weekends and holidays are allowed for.
MAX_AGE = {"news": 12, "review": 40, "nsdl_flows": 40, "nse_bulk": 40, "sebi_regs": 40, "rbi_regs": 40, "fbil_fx": 100, "nsdl_fpi_list": 60, "rbi_odi": 200, "dpiit_fdi": 200}

def stale(rows, now):
    """Sources that last ran too long ago, or have no run at all."""
    last = {r["source"]: datetime.fromisoformat(r["finished_at"]) for r in rows if r.get("finished_at")}
    return [f"{s}: {'no run found' if s not in last else f'last ran {(now - last[s]).total_seconds() / 3600:.0f} hours ago'} (limit {h})" for s, h in MAX_AGE.items() if s not in last or now - last[s] > timedelta(hours=h)]

def fetch(path, headers={}):
    for attempt in range(3):   # one slow answer is not an outage
        try:
            with urllib.request.urlopen(urllib.request.Request(SITE + path, headers={"User-Agent": "ict-watch", **headers}), timeout=30) as r: return r.status, r.headers, r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code < 500 or attempt == 2: return e.code, e.headers, ""
        except OSError as e:
            if attempt == 2: return 0, {}, str(e)
        time.sleep(20)

def check():
    bad = []
    for path, want, text in (("/", 200, "Indian Capital Tracker"), ("/investors/blackrock", 200, "BlackRock"), ("/countries", 200, "Countries"), ("/sitemap.xml", 200, "<urlset"), ("/app.js", 200, "function render"), ("/no-such-page", 404, "")):
        code, _, body = fetch(path)
        if code != want or text not in body: bad.append(f"{path} answered {code or 'nothing'}" + ("" if code != want else f' without "{text}"'))
    _, h, _ = fetch("/")
    for name, part in (("Strict-Transport-Security", "max-age"), ("Content-Security-Policy", "script-src 'self' 'sha256"), ("X-Content-Type-Options", "nosniff"), ("X-Frame-Options", "DENY")):
        if part not in (h.get(name) or ""): bad.append(f"security header {name} is missing or changed")
    key = re.search(r"sb_publishable_[\w-]+", fetch("/app.js")[2])
    if key:
        code, _, body = fetch("/sbz/rest/v1/runs_latest?select=source,finished_at", {"apikey": key[0]})
        bad += stale(json.loads(body), datetime.now(timezone.utc)) if code == 200 else [f"the data service answered {code}"]
    return bad

if __name__ == "__main__":
    now = datetime(2026, 12, 24, 12, tzinfo=timezone.utc); fresh = [{"source": s, "finished_at": "2026-12-24T11:00:00+00:00"} for s in MAX_AGE]
    assert stale(fresh, now) == [] and len(stale(fresh[1:], now)) == 1 and "13 hours" in stale([{"source": "news", "finished_at": "2026-12-23T23:00:00+00:00"}] + fresh[1:], now)[0]
    bad = check()
    print("\n".join(f"::error::{b}" for b in bad) or "all well"); sys.exit(bool(bad))
