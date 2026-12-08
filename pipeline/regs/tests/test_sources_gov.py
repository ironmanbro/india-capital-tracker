from datetime import date
from pathlib import Path

import pytest
from urllib.parse import urlsplit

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
        assert it.url.startswith("https://") and it.title
        h = urlsplit(it.url).hostname
        assert h == host or h.endswith("." + host)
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


def _fiu_html(*links):
    lis = "".join(f'<li><a href="{h}">{t}</a></li>' for h, t in links)
    return f'<div id="whatsnew"><ul>{lis}</ul></div>'


def test_fiu_lookalike_host_skipped_and_relative_resolved():
    items = fiu.parse(_fiu_html(("https://notfiuindia.gov.in/a.pdf", "Fake"),
                                ("https://fiuindia.gov.in.evil.com/a.pdf", "Fake2"),
                                ("http://fiuindia.gov.in/a.pdf", "Plain http"),
                                ("../../pdfs/downloads/Real.pdf", "Real")))
    assert [i.url for i in items] == ["https://fiuindia.gov.in/pdfs/downloads/Real.pdf"]


def test_fiu_href_kept_verbatim_no_rewrite():
    items = fiu.parse(_fiu_html(("../../pdfs/My File.pdf", "Spaced")))
    assert items[0].url == "https://fiuindia.gov.in/pdfs/My File.pdf"


def test_fiu_and_cbdt_dedupe_and_cap():
    items = fiu.parse(_fiu_html(*[("../../a.pdf", "Same"), ("../../a.pdf", "Same again")]))
    assert len(items) == 1
    many = _fiu_html(*[(f"../../f{i}.pdf", f"T{i}") for i in range(100)])
    assert len(fiu.parse(many)) == 60
    rows = "".join(f'<div class="views-row"><p>Notification No. {i}/2026 x <a href="https://www.incometax.gov.in/n{i}">c</a></p></div>'
                   for i in range(100))
    assert len(cbdt.parse(f'<div class="view-content">{rows}</div>')) == 60
    dup = ('<div class="view-content">' + '<div class="views-row"><p>T <a href="https://www.incometax.gov.in/x">c</a></p></div>' * 2 + '</div>')
    assert len(cbdt.parse(dup)) == 1
