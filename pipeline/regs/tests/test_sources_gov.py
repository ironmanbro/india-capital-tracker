from datetime import date
from pathlib import Path

import pytest

from regs import common
from regs.sources import SOURCES, SOURCE_NOTES, cbdt, fiu

FIX = Path(__file__).parent / "fixtures"
MODS = {"fiu": (fiu, "FIU-IND", "fiuindia.gov.in"), "cbdt": (cbdt, "CBDT", "incometax.gov.in")}


def _fx(name):
    return (FIX / f"{name}_list.html").read_text(encoding="utf-8")


@pytest.mark.parametrize("name", MODS)
def test_parse_fixture(name):
    mod, reg, host = MODS[name]
    items = mod.parse(_fx(name))
    assert len(items) >= 5
    assert len({i.url for i in items}) == len(items)
    for it in items:
        assert it.source == name and it.regulator == reg
        assert it.url.startswith("https://") and host in it.url and it.title
        assert it.published is None or isinstance(it.published, date)


def test_cbdt_dates_and_numbers():
    items = cbdt.parse(_fx("cbdt"))
    assert items[0].published == date(2026, 12, 7)
    assert items[0].number == "Notification No. 163/2026"
    assert "Click here" not in items[0].title


def test_fiu_urls_resolved_absolute():
    items = fiu.parse(_fx("fiu"))
    assert any(i.url.endswith(".pdf") for i in items)
    assert len(items) <= 60


@pytest.mark.parametrize("name", MODS)
@pytest.mark.parametrize("bad", ["", "<html></html>", "garbage", None, 5, {}, b"x"])
def test_parse_bad_raises(name, bad):
    with pytest.raises(ValueError, match="layout changed"):
        MODS[name][0].parse(bad)


class _R:
    def __init__(self, status=200, text=""):
        self.status_code, self.text = status, text


@pytest.mark.parametrize("name", MODS)
def test_fetch_uses_common_get(monkeypatch, name):
    mod = MODS[name][0]
    seen = []
    monkeypatch.setattr(common, "get", lambda url, **kw: seen.append(url) or _R(200, _fx(name)))
    assert len(mod.fetch()) >= 5
    assert seen == [mod.LIST_URL]


@pytest.mark.parametrize("name", MODS)
def test_fetch_propagates_and_non_200(monkeypatch, name):
    mod = MODS[name][0]
    def boom(url, **kw):
        raise OSError("net")
    monkeypatch.setattr(common, "get", boom)
    with pytest.raises(OSError):
        mod.fetch()
    monkeypatch.setattr(common, "get", lambda url, **kw: _R(403, "Access Denied"))
    with pytest.raises(RuntimeError):
        mod.fetch()


@pytest.mark.parametrize("name", MODS)
def test_registered(name):
    assert name in SOURCES and name in SOURCE_NOTES


def test_foreign_host_skipped():
    html = ('<div class="view-content"><div class="views-row"><div class="up-date">07-Dec-2026</div>'
            '<p>x y <a href="https://evil.example.com/a.pdf">Click here</a></p></div></div>')
    with pytest.raises(ValueError, match="layout changed"):
        cbdt.parse(html)
