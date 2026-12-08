"""Verified seed set of core FPI instruments: python -m pipeline.regs.seed (--dry-run | --apply --yes)

Rows come from seed/fpi_core.json; every entry was checked against the regulator's own page (see its
`verification` object, which is dropped before loading). --apply needs SUPABASE_URL and
SUPABASE_SERVICE_ROLE_KEY (never printed) and --yes, and writes with load.upsert_events (existing rows are kept). It first refuses (exit 3) if a seed URL already exists under another dedup_key, unless --allow-duplicates.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

from . import load
from .normalise import canonical_url

DEFAULT_PATH = str(Path(__file__).parent / "seed" / "fpi_core.json")
OFFICIAL_DOMAINS = ("sebi.gov.in", "rbi.org.in", "fiuindia.gov.in", "incometaxindia.gov.in", "incometax.gov.in",
                    "dpiit.gov.in", "indiacode.nic.in", "egazette.gov.in", "dea.gov.in", "ifsca.gov.in",
                    "nsdl.co.in", "cdslindia.com", "nseindia.com", "bseindia.com")
TOPICS = {"Registration", "KYC/AML", "Investment limits", "Debt routes", "FEMA", "Tax", "Custody & settlement",
          "Derivatives & P-notes", "Disclosure", "GIFT City", "Reporting", "Other"}
INSTRUMENTS = {"FPI", "FDI", "FVCI", "ODI", "GIFT City"}
STATUSES = {"unknown", "current", "amended", "superseded"}
SOURCES = {"sebi", "rbi", "fiu", "cbdt", "dpiit", "ifsca", "nsdl", "cdsl", "nse", "bse"}


def _on_official_domain(url: str) -> bool:
    p = urlsplit(url)
    h = p.hostname or ""
    return p.scheme == "https" and any(h == d or h.endswith("." + d) for d in OFFICIAL_DOMAINS)


def _words(s: str) -> set[str]:
    return set(re.findall(r"[a-z]{4,}", s.lower()))


def _sentences(s: str) -> int:
    return len(re.findall(r"[.!?](?:\s|$)", s))


def _validate(r: dict) -> None:
    if not isinstance(r, dict):
        raise ValueError(f"seed entry is not an object: {str(r)[:60]}")

    def need(cond: bool, msg: str) -> None:
        if not cond:
            raise ValueError(f"{r.get('url') or r.get('title')}: {msg}")
    need(bool(str(r.get("title", "")).strip()), "title missing")
    need(bool(str(r.get("regulator", "")).strip()), "regulator missing")
    need(_on_official_domain(r.get("url", "")), "url is not https on an official domain")
    for f in ("issued_on", "verified_on"):
        try:
            date.fromisoformat(r[f])
        except (KeyError, ValueError, TypeError):
            need(False, f"{f} is not a valid date")
    need(bool(r.get("topics")) and set(r["topics"]) <= TOPICS, "topics outside the taxonomy")
    need(bool(r.get("instruments")) and set(r["instruments"]) <= INSTRUMENTS, "instruments outside the allowed list")
    need(r.get("reg_status") in STATUSES, "reg_status invalid")
    need(r.get("classifier") == "review", "classifier must be 'review'")
    need(r.get("source") in SOURCES, "source not an accepted regulation source")
    need(r.get("dedup_key") == "seed:" + canonical_url(r.get("url", "")), "dedup_key must be 'seed:' + canonical url")
    need(r.get("title_key") == r.get("dedup_key"), "title_key must equal dedup_key")
    need(bool(str(r.get("summary", "")).strip()) and _sentences(str(r.get("summary", ""))) <= 2, "summary missing or over two sentences")
    v = r.get("verification")
    v = v if isinstance(v, dict) else {}
    ev = str(v.get("evidence", "")).strip()
    need(bool(ev) and len(ev) <= 200, "verification.evidence missing or over 200 chars")
    need(bool(_words(ev) & _words(r["title"])), "verification.evidence shares no words with the title")
    need(bool(v.get("fetched_on")) and bool(v.get("checked_fields")), "verification incomplete")
    if r["reg_status"] == "superseded":
        need(bool((v.get("status_evidence") or {}).get("quote")), "superseded needs status_evidence")


def load_rows(path: str) -> list[dict]:
    """Validated seed rows, without the `verification` key. Raises ValueError on any bad entry."""
    with open(path, encoding="utf-8") as f:
        raw = json.load(f)
    if not isinstance(raw, list) or not raw:
        raise ValueError("seed file must be a non-empty list")
    for r in raw:
        _validate(r)
    keys = [r["dedup_key"] for r in raw]
    if len(keys) != len(set(keys)):
        raise ValueError("duplicate dedup_key in seed file")
    return [{k: v for k, v in r.items() if k != "verification"} for r in raw]


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description="Load the verified FPI core regulation seed.")
    ap.add_argument("--path", default=DEFAULT_PATH)
    ap.add_argument("--dry-run", action="store_true", help="validate and print the row count; write nothing")
    ap.add_argument("--apply", action="store_true", help="upsert into events (needs env vars and --yes)")
    ap.add_argument("--yes", action="store_true", help="confirm that --apply may write")
    ap.add_argument("--allow-duplicates", action="store_true",
                    help="write even if a seed URL already exists under another dedup_key")
    a = ap.parse_args(argv)
    if a.apply == a.dry_run:
        print("choose exactly one of --dry-run or --apply", file=sys.stderr)
        return 2
    rows = load_rows(a.path)
    if a.dry_run:
        print(f"dry run: would write {len(rows)} rows")
        return 0
    url, key = os.environ.get("SUPABASE_URL", ""), os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not url or not key:
        print("--apply needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY", file=sys.stderr)
        return 2
    if not a.yes:
        print("--apply also needs --yes", file=sys.stderr)
        return 2
    # The collectors store the same document under "<source>:<url>"; a seed row would then show it twice.
    try:
        dup = load.existing_urls([r["url"] for r in rows], url, key)
    except Exception as e:
        print(f"could not check for collected duplicates ({type(e).__name__}); nothing written", file=sys.stderr)
        return 1
    if dup and not a.allow_duplicates:
        print("These seed documents already exist as other rows (the same document would appear twice).\n"
              "Remove or mark the other row first, or re-run with --allow-duplicates:\n  " + "\n  ".join(sorted(dup)),
              file=sys.stderr)
        return 3
    added = load.upsert_events(rows, url, key)
    print(f"seed: {len(rows)} rows, {added} new")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
