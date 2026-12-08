import time

import requests

from regs import common


class FakeResp:
    def __init__(self, status=200):
        self.status_code = status
        self.content = b"x"


def _patch(monkeypatch, statuses, calls):
    seq = list(statuses)

    def fake_get(url, **kw):
        calls.append((url, kw, time.monotonic()))
        s = seq.pop(0)
        if isinstance(s, Exception):
            raise s
        return FakeResp(s)

    monkeypatch.setattr(common._session, "get", fake_get)
    monkeypatch.setattr(common, "_last", 0.0)
    monkeypatch.setattr(common.time, "sleep", lambda s: None)


def test_browser_headers(monkeypatch):
    calls = []
    _patch(monkeypatch, [200], calls)
    common.get("https://example.org/a")
    h = calls[0][1]["headers"]
    assert "Chrome" in h["User-Agent"] and "python-requests" not in h["User-Agent"]
    assert h["Accept"].startswith("text/html,application/xhtml+xml")
    assert calls[0][1]["timeout"] == 30


def test_rbi_rss_minimal_ua(monkeypatch):
    calls = []
    _patch(monkeypatch, [200, 200], calls)
    common.get("https://www.rbi.org.in/notifications_rss.xml")
    common.get("https://www.rbi.org.in/Scripts/NotificationUser.aspx")
    assert "Mozilla" not in calls[0][1]["headers"]["User-Agent"]
    assert "Chrome" in calls[1][1]["headers"]["User-Agent"]


def test_404_does_not_raise(monkeypatch):
    calls = []
    _patch(monkeypatch, [404], calls)
    assert common.get("https://example.org/x").status_code == 404
    assert len(calls) == 1


def test_retries_then_ok(monkeypatch):
    calls = []
    _patch(monkeypatch, [503, requests.ConnectionError("x"), 200], calls)
    assert common.get("https://example.org/x").status_code == 200
    assert len(calls) == 3


def test_network_error_raises_after_retries(monkeypatch):
    calls = []
    _patch(monkeypatch, [requests.ConnectionError("x")] * 4, calls)
    try:
        common.get("https://example.org/x")
        assert False
    except requests.ConnectionError:
        pass
    assert len(calls) == 4


def test_spacing(monkeypatch):
    calls = []
    _patch(monkeypatch, [200, 200], calls)
    slept = []
    monkeypatch.setattr(common.time, "sleep", lambda s: slept.append(s))
    common.get("https://example.org/1")
    common.get("https://example.org/2")
    assert slept and 0 < slept[-1] <= 1.0
