"""Run the regulation collectors: python -m pipeline.regs.run [--dry-run] [--only NAME]

Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (never printed); REGS_ENABLE (comma list) opts in the sources
that are disabled by default for terms-of-use reasons (nse, fiu). Disabled sources are skipped and are never
counted as failed or stale. Exit 1 if every source failed or a source is stale (no successful run with items found within its per-source threshold, sources.STALE_DAYS; default 3 days).
"""
from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime, timezone

from . import load, sources
from .normalise import to_event_row


def main(argv: list[str], stale_days: int | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only")
    args = ap.parse_args(argv)
    url, key = os.environ.get("SUPABASE_URL", ""), os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not args.dry_run and not (url and key):
        print("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
        return 1
    enabled = {n.strip().lower() for n in os.environ.get("REGS_ENABLE", "").split(",") if n.strip()}
    names = []
    for n in sources.SOURCES:
        if args.only and n != args.only:
            continue
        if n in sources.DISABLED_BY_DEFAULT and n not in enabled:
            print(f"{n}: disabled (terms of use; set REGS_ENABLE=nse,fiu)")
            continue
        names.append(n)
    if not names:
        print("no sources to run")
        return 1
    failed = 0
    ran: list[str] = []
    for name in names:
        ran.append(name)
        started = datetime.now(timezone.utc)  # taken before the fetch, so it includes fetch time
        found = added = 0
        err = None
        try:
            items = sources.SOURCES[name]()
            found = len(items)
            rows, seen = [], set()
            for it in items:
                row = it if isinstance(it, dict) else to_event_row(it)  # news rows arrive finished
                if row and row["dedup_key"] not in seen:
                    seen.add(row["dedup_key"])
                    rows.append(row)
            if args.dry_run:
                print(f"{name}: {found} found, {len(rows)} kept (dry run)")
                continue
            added = load.upsert_events(rows, url, key) if rows else 0
            print(f"{name}: {found} found, {len(rows)} kept, {added} new")
        except Exception as e:  # one source failing must not stop the others
            failed += 1
            added = getattr(e, "added", 0)
            err = f"{type(e).__name__}: {e}"[:500]
            print(f"{name}: FAILED {err} ({added} new before failure)")
        if args.dry_run:
            continue
        try:
            load.log_run(name, started, err is None, found, added, err, url, key)
        except Exception as e2:  # a lost audit row must not flip the source's result
            print(f"{name}: WARNING could not log run: {type(e2).__name__}")
    for name in ran:
        if name in sources.SOURCE_NOTES:
            print(f"NOTE {name}: {sources.SOURCE_NOTES[name]}")
    stale: list[str] = []
    stale_err = False
    if not args.dry_run:
        try:
            by_days: dict[int, list[str]] = {}
            for n in names:  # per-source threshold; stale_days overrides all (tests, manual use)
                by_days.setdefault(stale_days or sources.STALE_DAYS.get(n, sources.STALE_DAYS_DEFAULT), []).append(n)
            for days, group in by_days.items():
                stale += [f"{n} ({days}d)" for n in load.stale_sources(group, days, url, key)]
        except Exception as e:
            print(f"STALE CHECK FAILED: {type(e).__name__}")
            stale_err = True
    if stale:
        print(f"STALE (no successful run that found items within its threshold): {', '.join(stale)}")
    return 1 if (failed == len(names) or stale or stale_err) else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
