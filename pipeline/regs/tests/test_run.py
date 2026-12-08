import pytest

from regs import load, run, sources
from regs.common import RawItem


def good():
    return [RawItem(source="good", regulator="SEBI", title="FPI circular on investment limits",
                    url="https://example.com/a")]


def bad():
    raise RuntimeError("boom")


@pytest.fixture
def calls(monkeypatch):
    c = {"upsert": [], "runs": [], "stale": []}
    monkeypatch.setenv("SUPABASE_URL", "http://x")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "k")
    monkeypatch.setattr(load, "upsert_events", lambda rows, url, key: c["upsert"].append(rows) or len(rows))
    monkeypatch.setattr(load, "log_run", lambda *a, **k: c["runs"].append((a, k)))
    monkeypatch.setattr(load, "stale_sources", lambda names, days, url, key: c["stale"] or [])
    return c


def set_sources(monkeypatch, **srcs):
    monkeypatch.setattr(sources, "SOURCES", dict(srcs))


def test_one_failing_source_does_not_stop_others(monkeypatch, calls):
    set_sources(monkeypatch, bad=bad, good=good)
    assert run.main([]) == 0
    assert len(calls["upsert"]) == 1
    oks = {a[0]: a[2] for a, _ in calls["runs"]}
    assert oks == {"bad": False, "good": True}


def test_dry_run_writes_nothing(monkeypatch, calls, capsys):
    set_sources(monkeypatch, good=good)
    assert run.main(["--dry-run"]) == 0
    assert calls["upsert"] == [] and calls["runs"] == []


def test_all_sources_failed_returns_1(monkeypatch, calls):
    set_sources(monkeypatch, bad=bad, bad2=bad)
    assert run.main([]) == 1


def test_stale_source_returns_1_and_is_listed_in_output(monkeypatch, calls, capsys):
    set_sources(monkeypatch, good=good)
    calls["stale"] = ["good"]
    assert run.main([]) == 1
    assert "good" in capsys.readouterr().out
