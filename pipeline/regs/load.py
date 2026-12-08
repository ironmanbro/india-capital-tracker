"""Supabase (PostgREST) loader for the regulation collectors. Stdlib only; never logs the key."""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

BATCH = 200


def _req(method: str, url: str, key: str, body=None, prefer: str | None = None):
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    if prefer:
        headers["Prefer"] = prefer
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read()
    return json.loads(raw) if raw else None


class UpsertError(Exception):
    """A batch failed; `added` rows from earlier batches were already committed."""

    def __init__(self, added: int, cause: Exception):
        super().__init__(f"{type(cause).__name__}: {cause}"[:500])
        self.added = added


def upsert_events(rows: list[dict], url: str, key: str) -> int:
    """Insert rows, ignoring duplicates on dedup_key. Returns the number of new rows."""
    added = 0
    for i in range(0, len(rows), BATCH):
        try:
            out = _req("POST", f"{url}/rest/v1/events?on_conflict=dedup_key", key, rows[i:i + BATCH],
                       "resolution=ignore-duplicates,return=representation")
        except Exception as e:
            raise UpsertError(added, e) from e
        added += len(out or [])
    return added


def log_run(source: str, started: datetime, ok: bool, found: int, added: int, error: str | None,
            url: str, key: str) -> None:
    _req("POST", f"{url}/rest/v1/runs", key, {
        "source": f"regs_{source}", "started_at": started.isoformat(),
        "finished_at": datetime.now(timezone.utc).isoformat(), "ok": ok,
        "items_found": found, "items_new": added, "error": error[:500] if error else None,
    }, "return=minimal")


def stale_sources(names: list[str], days: int, url: str, key: str) -> list[str]:
    """Names with no runs row showing new items in the last `days` days."""
    if not names:
        return []
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    srcs = ",".join(f"regs_{n}" for n in names)
    q = urllib.parse.urlencode({"select": "source", "source": f"in.({srcs})", "items_new": "gt.0",
                                "started_at": f"gte.{since}", "limit": "1000"})
    seen = {r["source"] for r in _req("GET", f"{url}/rest/v1/runs?{q}", key) or []}
    return [n for n in names if f"regs_{n}" not in seen]
