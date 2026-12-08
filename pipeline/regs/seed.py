"""Verified seed set of core FPI instruments: python -m pipeline.regs.seed (--dry-run | --apply --yes)

Rows come from seed/fpi_core.json; every entry was checked against the regulator's own page (see its
`verification` object, which is dropped before loading). --apply needs SUPABASE_URL and
SUPABASE_SERVICE_ROLE_KEY (never printed) and --yes. A seed document that already exists in events (same URL, or a
URL listed in its optional `match_url` list) is UPDATED in place (classifier 'review', reg_status, verified_on, topics,
reg_number, title and url verbatim, and the other verified fields); only documents not found are inserted under their
`seed:` dedup_key. --dry-run reports the insert/update split when SUPABASE_URL and the key are set (read-only).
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
    m = r.get("match_url", [])
    need(isinstance(m, list) and all(isinstance(u, str) and _on_official_domain(u) for u in m),
         "match_url must be a list of https official-domain URLs")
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
    """Validated seed rows, without the `verification` key (`match_url`, if any, is kept for plan()). Raises ValueError on any bad entry."""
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


# Fields of a seed row that an update must not touch: keys and the collector's own source labels.
_NO_UPDATE = {"dedup_key", "title_key", "source", "source_name", "match_url"}


def _strip(r: dict) -> dict:
    return {k: v for k, v in r.items() if k != "match_url"}


def plan(rows: list[dict], url: str, key: str) -> tuple[list[dict], list[tuple[dict, dict]]]:
    """Split rows into (to insert, [(row, existing event)] to update). Read-only.

    An existing event matches by the row's url or any `match_url`; the row already stored under the row's own
    dedup_key wins, else the lowest id. Event_type is re-asserted, so a document an earlier review marked
    irrelevant becomes a verified regulation row again.
    """
    cands = sorted({u for r in rows for u in [r["url"], *r.get("match_url", [])]})
    found = load.find_events(cands, url, key)
    ins, upd = [], []
    for r in rows:
        mine = {r["url"], *r.get("match_url", [])}
        hits = [e for e in found if e.get("url") in mine]
        # own dedup_key first, then rows that are not duplicates of another row, then lowest id
        hits.sort(key=lambda e: (e.get("dedup_key") != r["dedup_key"], e.get("duplicate_of") is not None, e["id"]))
        if not hits:
            ins.append(r)
            continue
        best = hits[0]
        if best.get("duplicate_of") is not None:  # only duplicates matched: update the row they point at
            best = {"id": best["duplicate_of"], "url": best.get("url"), "dedup_key": None}
        upd.append((r, best))
    return ins, upd


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description="Load the verified FPI core regulation seed.")
    ap.add_argument("--path", default=DEFAULT_PATH)
    ap.add_argument("--dry-run", action="store_true", help="validate and print the row count; write nothing")
    ap.add_argument("--apply", action="store_true", help="upsert into events (needs env vars and --yes)")
    ap.add_argument("--yes", action="store_true", help="confirm that --apply may write")
    a = ap.parse_args(argv)
    if a.apply == a.dry_run:
        print("choose exactly one of --dry-run or --apply", file=sys.stderr)
        return 2
    rows = load_rows(a.path)
    url, key = os.environ.get("SUPABASE_URL", ""), os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if a.dry_run:
        if url and key:
            try:
                ins, upd = plan(rows, url, key)
                print(f"dry run: would write {len(rows)} rows: {len(ins)} inserts, {len(upd)} updates of existing rows")
                return 0
            except Exception as e:
                print(f"(could not look up existing rows: {type(e).__name__})")
        print(f"dry run: would write {len(rows)} rows (insert/update split needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)")
        return 0
    if not url or not key:
        print("--apply needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY", file=sys.stderr)
        return 2
    if not a.yes:
        print("--apply also needs --yes", file=sys.stderr)
        return 2
    try:
        ins, upd = plan(rows, url, key)
    except Exception as e:
        print(f"could not look up existing rows ({type(e).__name__}); nothing written", file=sys.stderr)
        return 1
    for r, ev in upd:
        fields = {k: v for k, v in r.items() if k not in _NO_UPDATE}
        try:
            load.patch_event(ev["id"], fields, url, key)
        except Exception as e:
            print(f"update of event {ev['id']} failed ({type(e).__name__}); stopping", file=sys.stderr)
            return 1
    added = load.upsert_events([_strip(r) for r in ins], url, key) if ins else 0
    print(f"seed: {len(rows)} rows, {added} inserted, {len(upd)} updated")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
