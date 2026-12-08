"""Supabase (PostgREST) loader for the regulation collectors. Stdlib only; never logs the key."""
from __future__ import annotations

import json
import urllib.error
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
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
    except urllib.error.HTTPError as e:
        try:
            detail = e.read().decode("utf-8", "replace")[:300]
        except Exception:
            detail = ""
        # keep the server's explanation (it names the failing column or rule); the key is never in a response body
        raise RuntimeError(f"HTTP {e.code} {e.reason}: {detail}".strip()) from None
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
    """Names with no successful runs row that found items (items_found > 0, ok) in the last `days` days.

    A source that fetched fine but had nothing new is healthy; one that finds nothing or fails is not.

    First-run grace: a source whose oldest runs row is newer than `days` days has not been running long enough
    to judge, so it is not reported (otherwise a source with nothing new on its first day turns the run red).
    """
    if not names:
        return []
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()

    def sources_with(extra: dict, among: list[str]) -> set[str]:
        srcs = ",".join(f"regs_{n}" for n in among)
        q = urllib.parse.urlencode({"select": "source", "source": f"in.({srcs})", **extra,
                                    "order": "started_at.desc", "limit": "1000"})
        return {r["source"] for r in _req("GET", f"{url}/rest/v1/runs?{q}", key) or []}

    seen = sources_with({"ok": "eq.true", "items_found": "gt.0", "started_at": f"gte.{since}"}, names)
    quiet = [n for n in names if f"regs_{n}" not in seen]
    if not quiet:
        return []
    mature = sources_with({"started_at": f"lt.{since}"}, quiet)
    return [n for n in quiet if f"regs_{n}" in mature]


def existing_urls(urls: list[str], url: str, key: str) -> set[str]:
    """Those of `urls` that already exist in events under any dedup_key (read-only)."""
    found: set[str] = set()
    for i in range(0, len(urls), 20):
        chunk = urls[i:i + 20]
        quoted = ",".join('"' + u.replace('"', "%22") + '"' for u in chunk)
        q = urllib.parse.urlencode({"select": "url", "url": f"in.({quoted})", "limit": "1000"})
        found |= {r["url"] for r in _req("GET", f"{url}/rest/v1/events?{q}", key) or []}
    return found


def find_events(urls: list[str], url: str, key: str) -> list[dict]:
    """id, url, dedup_key, duplicate_of of the events whose url is exactly one of `urls` (read-only)."""
    out: list[dict] = []
    for i in range(0, len(urls), 20):
        quoted = ",".join('"' + u.replace('"', "%22") + '"' for u in urls[i:i + 20])
        q = urllib.parse.urlencode({"select": "id,url,dedup_key,duplicate_of", "url": f"in.({quoted})", "order": "id.asc", "limit": "1000"})
        out += _req("GET", f"{url}/rest/v1/events?{q}", key) or []
    return out


def patch_event(event_id: int, fields: dict, url: str, key: str) -> None:
    """Update one events row by id."""
    _req("PATCH", f"{url}/rest/v1/events?id=eq.{int(event_id)}", key, fields, "return=minimal")
