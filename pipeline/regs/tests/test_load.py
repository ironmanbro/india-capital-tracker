import io
import json
import urllib.error
from datetime import datetime, timezone

import pytest

from regs import load

URL, KEY = "http://sb.test", "SECRETKEY123"


class Resp(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        pass


@pytest.fixture
def net(monkeypatch):
    n = {"reqs": [], "reply": lambda body: []}

    def fake(req, timeout=0):
        body = json.loads(req.data) if req.data else None
        n["reqs"].append((req, body))
        return Resp(json.dumps(n["reply"](body)).encode())
    monkeypatch.setattr(load.urllib.request, "urlopen", fake)
    return n


def test_upsert_url_headers_batches_and_count(net):
    net["reply"] = lambda body: body  # echo = all new
    rows = [{"dedup_key": str(i)} for i in range(450)]
    assert load.upsert_events(rows, URL, KEY) == 450
    assert [len(b) for _, b in net["reqs"]] == [200, 200, 50]
    req = net["reqs"][0][0]
    assert req.full_url == f"{URL}/rest/v1/events?on_conflict=dedup_key"
    h = {k.lower(): v for k, v in req.header_items()}
    assert h["prefer"] == "resolution=ignore-duplicates,return=representation"
    assert h["apikey"] == KEY and h["authorization"] == f"Bearer {KEY}"
    assert req.get_method() == "POST"


def test_upsert_counts_only_returned_rows(net):
    net["reply"] = lambda body: body[:1]
    assert load.upsert_events([{"dedup_key": "a"}, {"dedup_key": "b"}], URL, KEY) == 1


def test_non_2xx_raises_with_partial_count_and_no_key(monkeypatch, net):
    calls = []

    def fake(req, timeout=0):
        calls.append(1)
        if len(calls) == 2:
            raise urllib.error.HTTPError(req.full_url, 500, "err", {}, None)
        return Resp(json.dumps([{}] * 200).encode())
    monkeypatch.setattr(load.urllib.request, "urlopen", fake)
    with pytest.raises(load.UpsertError) as ei:
        load.upsert_events([{"dedup_key": str(i)} for i in range(300)], URL, KEY)
    assert ei.value.added == 200 and KEY not in str(ei.value)


def test_log_run_shape_and_truncation(net):
    t = datetime(2026, 1, 1, tzinfo=timezone.utc)
    load.log_run("sebi", t, False, 5, 2, "x" * 900, URL, KEY)
    req, body = net["reqs"][0]
    assert req.full_url == f"{URL}/rest/v1/runs"
    assert set(body) == {"source", "started_at", "finished_at", "ok", "items_found", "items_new", "error"}
    assert body["source"] == "regs_sebi" and body["ok"] is False
    assert body["items_found"] == 5 and body["items_new"] == 2 and len(body["error"]) == 500


def test_stale_sources_query_and_result(net):
    net["reply"] = lambda body: [{"source": "regs_fresh"}]
    assert load.stale_sources(["fresh", "never"], 3, URL, KEY) == ["never"]
    url = net["reqs"][0][0].full_url
    assert "items_new=gt.0" in url and "started_at=gte." in url
    assert "regs_fresh" in url and "regs_never" in url


def test_stale_sources_empty_names_no_request(net):
    assert load.stale_sources([], 3, URL, KEY) == []
    assert net["reqs"] == []
