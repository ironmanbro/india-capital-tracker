import json
from datetime import date
from pathlib import Path

import pytest

from regs import common
from regs.sources import SOURCES, exchanges

FIX = Path(__file__).parent / "fixtures"


def _nse():
    return json.loads((FIX / "nse_circulars.json").read_text(encoding="utf-8"))


def _bse():
    return (FIX / "bse_notices.xml").read_bytes()


def test_nse_parse_fixture():
    items = exchanges.parse_nse(_nse())
    assert len(items) >= 5
    assert len({i.url for i in items}) == len(items)
    for it in items:
        assert it.source == "nse" and it.regulator == "NSE"
        assert it.url.startswith("https://") and it.title
        assert isinstance(it.published, date)
    assert any(it.number and it.number.startswith("NSE/") for it in items)


def test_bse_parse_fixture():
    items = exchanges.parse_bse(_bse())
    assert len(items) >= 5
    for it in items:
        assert it.source == "bse" and it.regulator == "BSE"
        assert it.url.startswith("https://www.bseindia.com/") and it.title
        assert isinstance(it.published, date)
        assert it.number is None


@pytest.mark.parametrize("bad", [{}, {"data": []}, {"data": ["x"]}, "x", None, [], [1, "a"], {"data": {"a": 1}}])
def test_nse_garbage(bad):
    with pytest.raises(ValueError, match="layout changed"):
        exchanges.parse_nse(bad)


@pytest.mark.parametrize("bad", [b"", b"garbage", None, 5, b"<rss><channel></channel></rss>", b"<a><item>x</item></a>"])
def test_bse_garbage(bad):
    with pytest.raises(ValueError, match="layout changed"):
        exchanges.parse_bse(bad)


def test_nse_bad_date_and_no_url():
    ok = {"sub": "T", "circFilelink": "https://nsearchives.nseindia.in/a.pdf", "cirDate": "zz", "circDisplayNo": "NSE/X/1"}
    nourl = {"sub": "U", "circFilelink": "", "cirDate": "20260101"}
    http = {"sub": "V", "circFilelink": "http://x/a.pdf", "cirDate": "20260101"}
    items = exchanges.parse_nse({"data": [ok, nourl, http, "junk"]})
    assert len(items) == 1 and items[0].published is None and items[0].number == "NSE/X/1"


def test_nse_all_without_url_raises():
    with pytest.raises(ValueError, match="layout changed"):
        exchanges.parse_nse({"data": [{"sub": "U", "circFilelink": ""}]})


class R:
    def __init__(self, status=200, j=None, content=b""):
        self.status_code, self._j, self.content = status, j, content

    def json(self):
        return self._j


def test_fetch_nse_uses_common_get(monkeypatch):
    calls, kws = [], []

    def fake(url, **kw):
        calls.append(url)
        kws.append(kw)
        return R(200, _nse()) if "/api/circulars" in url else R(200)

    monkeypatch.setattr(common, "get", fake)
    assert len(exchanges.fetch_nse()) >= 5
    assert len(calls) == 2 and "/api/circulars" in calls[1]
    assert kws[1]["headers"]["Referer"].startswith("https://www.nseindia.com/")
    assert "json" in kws[1]["headers"]["Accept"]


def test_fetch_bse_uses_common_get(monkeypatch):
    monkeypatch.setattr(common, "get", lambda url, **kw: R(200, content=_bse()))
    assert len(exchanges.fetch_bse()) >= 5


@pytest.mark.parametrize("fn", ["fetch_nse", "fetch_bse"])
def test_fetch_propagates_errors(monkeypatch, fn):
    def boom(url, **kw):
        raise ConnectionError("down")

    monkeypatch.setattr(common, "get", boom)
    with pytest.raises(ConnectionError):
        getattr(exchanges, fn)()


@pytest.mark.parametrize("fn", ["fetch_nse", "fetch_bse"])
def test_fetch_non_200_raises(monkeypatch, fn):
    monkeypatch.setattr(common, "get", lambda url, **kw: R(403))
    with pytest.raises(RuntimeError):
        getattr(exchanges, fn)()


def test_registered():
    assert SOURCES["nse"] is exchanges.fetch_nse
    assert SOURCES["bse"] is exchanges.fetch_bse


def test_foreign_host_skipped():
    row = {"sub": "T", "cirDate": "20260101"}
    items = exchanges.parse_nse({"data": [
        {**row, "circFilelink": "https://evil.example.com/a.pdf"},
        {**row, "circFilelink": "https://notnseindia.com/a.pdf"},
        {**row, "circFilelink": "https://nsearchives.nseindia.com/a.pdf"}]})
    assert [i.url for i in items] == ["https://nsearchives.nseindia.com/a.pdf"]
    xml = ("<rss><channel><item><title>A</title><link>https://evil.example.com/a.pdf</link></item>"
           "<item><title>B</title><link>https://www.bseindia.com/b.pdf</link></item></channel></rss>")
    assert [i.url for i in exchanges.parse_bse(xml.encode())] == ["https://www.bseindia.com/b.pdf"]
