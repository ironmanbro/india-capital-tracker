import json
from datetime import date
from pathlib import Path

import pytest

from regs import common
from regs.sources import SOURCES, dpiit

FIX = Path(__file__).parent / "fixtures" / "dpiit_press_notes.json"


def _fixture():
    return json.loads(FIX.read_text(encoding="utf-8"))


def test_parse_fixture():
    items = dpiit.parse(_fixture())
    assert len(items) >= 5
    for it in items:
        assert it.source == "dpiit" and it.regulator == "DPIIT"
        assert it.url.startswith("https://") and it.title
        assert isinstance(it.published, date)
    first = items[0]
    assert first.title == "Press Note 4 (2026)"
    assert first.published == date(2026, 11, 17)
    assert first.number == "Press Note 4 (2026 Series)"
    assert any(it.number is None for it in items)  # "Press Notes (2025)" compilations carry no number
    assert any(it.url.endswith(".pdf") for it in items)


def test_parse_garbage_raises():
    for bad in ({}, {"list": {"posts": []}, "files": {}}, "x", None, []):
        with pytest.raises(ValueError, match="layout changed"):
            dpiit.parse(bad)


def test_fetch_uses_common_get(monkeypatch):
    d = _fixture()
    calls = []

    class R:
        status_code = 200

        def __init__(self, j):
            self._j = j

        def json(self):
            return self._j

    def fake(url, **kw):
        calls.append(url)
        return R(d["list"] if "document/documents" in url else d["files"])

    monkeypatch.setattr(common, "get", fake)
    items = dpiit.fetch()
    assert len(items) >= 5 and len(calls) == 2
    assert "document_category=orders-and-notices" in calls[0]


def test_fetch_propagates_errors(monkeypatch):
    def boom(url, **kw):
        raise ConnectionError("down")

    monkeypatch.setattr(common, "get", boom)
    with pytest.raises(ConnectionError):
        dpiit.fetch()


def test_registered():
    assert SOURCES["dpiit"] is dpiit.fetch
