"""Run the regulation collectors: python -m pipeline.regs.run [--dry-run] [--only NAME]

Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (never printed). Exit 1 if every source failed or a source is stale.
"""
from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime, timezone

from . import load, sources
from .normalise import to_event_row

STALE_DAYS = 3


def main(argv: list[str], stale_days: int = STALE_DAYS) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only")
    args = ap.parse_args(argv)
    url, key = os.environ.get("SUPABASE_URL", ""), os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not args.dry_run and not (url and key):
        print("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
        return 1
    names = [n for n in sources.SOURCES if not args.only or n == args.only]
    if not names:
        print("no sources to run")
        return 1
    failed = 0
    for name in names:
        started = datetime.now(timezone.utc)
        try:
            items = sources.SOURCES[name]()
            rows, seen = [], set()
            for it in items:
                row = to_event_row(it)
                if row and row["dedup_key"] not in seen:
                    seen.add(row["dedup_key"])
                    rows.append(row)
            if args.dry_run:
                print(f"{name}: {len(items)} found, {len(rows)} kept (dry run)")
                continue
            added = load.upsert_events(rows, url, key) if rows else 0
            load.log_run(name, started, True, len(items), added, None, url, key)
            print(f"{name}: {len(items)} found, {len(rows)} kept, {added} new")
        except Exception as e:  # one source failing must not stop the others
            failed += 1
            msg = f"{type(e).__name__}: {e}"[:500]
            print(f"{name}: FAILED {msg}")
            if not args.dry_run:
                try:
                    load.log_run(name, started, False, 0, 0, msg, url, key)
                except Exception as e2:
                    print(f"{name}: could not log run: {type(e2).__name__}")
    stale: list[str] = []
    if not args.dry_run:
        try:
            stale = load.stale_sources(names, stale_days, url, key)
        except Exception as e:
            print(f"stale check failed: {type(e).__name__}")
    if stale:
        print(f"STALE (no new items in {stale_days} days): {', '.join(stale)}")
    return 1 if (failed == len(names) or stale) else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
