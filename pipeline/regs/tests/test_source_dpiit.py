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
    assert first.number == "Press Note 4 (2026)"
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


def _payload(title, date="01/02/2020", url="https://www.dpiit.gov.in/a.pdf"):
    return {"list": {"posts": [{"ID": 1, "post_title": title, "post_slug": "s",
                                "acf_data": {"date": date, "file": [{"file": [9]}]}}]},
            "files": {"posts": [{"ID": 9, "acf_data": {"pdf": {"url": url}}}]}}


@pytest.mark.parametrize("title,num", [
    ("Press Note 3 (2020 Series)", "Press Note 3 (2020 Series)"),
    ("Press Note 4 (2026)", "Press Note 4 (2026)"),
    ("Press Notes (2009)", None),
])
def test_number_verbatim(title, num):
    assert dpiit.parse(_payload(title))[0].number == num


def test_non_dict_posts_layout_changed():
    with pytest.raises(ValueError, match="layout changed"):
        dpiit.parse({"list": {"posts": ["a"]}, "files": {"posts": []}})


def test_bad_date_is_none():
    assert dpiit.parse(_payload("Press Note 1 (2020)", date="garbage"))[0].published is None
    assert dpiit.parse(_payload("Press Note 1 (2020)", date=""))[0].published is None


def test_non_https_url_skipped():
    with pytest.raises(ValueError, match="layout changed"):
        dpiit.parse(_payload("Press Note 1 (2020)", url="http://x/a.pdf"))


def test_no_constructed_slug_url():
    # a post whose file has no URL is skipped, never given a guessed documents/<slug> link
    p = _payload("Press Note 1 (2020)")
    p["files"]["posts"][0]["acf_data"] = {}
    with pytest.raises(ValueError, match="layout changed"):
        dpiit.parse(p)


def test_duplicate_urls_deduped():
    p = _payload("Press Note 1 (2020)")
    p["list"]["posts"].append({**p["list"]["posts"][0], "ID": 2, "post_title": "Press Note 1 (2020) again"})
    assert len(dpiit.parse(p)) == 1


def test_first_file_id_guards():
    for bad in (None, "x", {}, {"acf_data": "x"}, {"acf_data": {"file": "x"}},
                {"acf_data": {"file": ["x", {"file": "y"}, {"file": []}]}}):
        assert dpiit._first_file_id(bad) is None


def test_fetch_odd_list_payload_and_empty_ids(monkeypatch):
    calls = []

    class R:
        status_code = 200

        def __init__(self, j):
            self._j = j

        def json(self):
            return self._j

    def fake(url, **kw):
        calls.append(url)
        return R({"posts": [{"post_title": "Press Note 1 (2020)", "acf_data": {}}]})

    monkeypatch.setattr(common, "get", fake)
    with pytest.raises(ValueError, match="layout changed"):
        dpiit.fetch()
    assert len(calls) == 1  # no ids: the files endpoint is not called
    monkeypatch.setattr(common, "get", lambda url, **kw: R(["not", "a", "dict"]))
    with pytest.raises(ValueError, match="layout changed"):
        dpiit.fetch()
