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


def test_partial_batch_failure_logs_real_counts(monkeypatch, calls):
    def up(rows, url, key):
        raise load.UpsertError(200, RuntimeError("batch 2"))
    monkeypatch.setattr(load, "upsert_events", up)
    set_sources(monkeypatch, good=good)
    run.main([])
    (a, _), = calls["runs"]
    assert a[2] is False and a[3] == 1 and a[4] == 200


def test_log_run_failure_does_not_flip_ok(monkeypatch, calls, capsys):
    def boom(*a, **k):
        raise RuntimeError("503")
    monkeypatch.setattr(load, "log_run", boom)
    set_sources(monkeypatch, good=good)
    assert run.main([]) == 0
    out = capsys.readouterr().out
    assert "FAILED" not in out and "WARNING" in out


def test_stale_check_failure_exits_1(monkeypatch, calls, capsys):
    def boom(*a):
        raise RuntimeError("x")
    monkeypatch.setattr(load, "stale_sources", boom)
    set_sources(monkeypatch, good=good)
    assert run.main([]) == 1
    assert "STALE CHECK FAILED" in capsys.readouterr().out


def test_key_absent_from_output_on_failure(monkeypatch, calls, capsys):
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "SECRETKEY123")
    set_sources(monkeypatch, bad=bad)
    run.main([])
    out = capsys.readouterr()
    assert "SECRETKEY123" not in out.out + out.err


@pytest.mark.parametrize("args", [[], ["--dry-run"]])
def test_source_notes_printed(monkeypatch, calls, capsys, args):
    set_sources(monkeypatch, good=good, other=good)
    monkeypatch.setattr(sources, "SOURCE_NOTES", {"good": "only partial coverage."})
    run.main(args)
    out = capsys.readouterr().out
    assert "NOTE good: only partial coverage." in out
    assert "NOTE other" not in out


def test_disabled_by_default_source_skipped_and_not_stale(monkeypatch, calls, capsys):
    set_sources(monkeypatch, good=good, nse=bad)
    monkeypatch.setattr(sources, "DISABLED_BY_DEFAULT", frozenset({"nse"}))
    monkeypatch.delenv("REGS_ENABLE", raising=False)
    seen = {}
    monkeypatch.setattr(load, "stale_sources", lambda names, days, url, key: seen.setdefault("n", names) and [])
    assert run.main([]) == 0
    out = capsys.readouterr().out
    assert "nse: disabled (terms of use; set REGS_ENABLE=nse,fiu)" in out
    assert "FAILED" not in out
    assert seen["n"] == ["good"]
    assert [a[0] for a, _ in calls["runs"]] == ["good"]


def test_regs_enable_opts_source_in(monkeypatch, calls):
    set_sources(monkeypatch, good=good, nse=good, fiu=good)
    monkeypatch.setattr(sources, "DISABLED_BY_DEFAULT", frozenset({"nse", "fiu"}))
    monkeypatch.setenv("REGS_ENABLE", "NSE, other")
    assert run.main([]) == 0
    assert sorted(a[0] for a, _ in calls["runs"]) == ["good", "nse"]


def test_only_all_disabled_runs_nothing(monkeypatch, calls, capsys):
    set_sources(monkeypatch, nse=good)
    monkeypatch.setattr(sources, "DISABLED_BY_DEFAULT", frozenset({"nse"}))
    assert run.main(["--only", "nse"]) == 1
    assert calls["upsert"] == []


def test_real_registry_disables_nse_and_fiu():
    assert sources.DISABLED_BY_DEFAULT == {"nse", "fiu"}
    assert {"nse", "fiu"} <= set(sources.SOURCES)


def test_only_runs_one_source(monkeypatch, calls):
    set_sources(monkeypatch, good=good, other=good)
    assert run.main(["--only", "other"]) == 0
    assert [a[0] for a, _ in calls["runs"]] == ["other"]


def test_only_unknown_source_returns_1(monkeypatch, calls, capsys):
    set_sources(monkeypatch, good=good)
    assert run.main(["--only", "nope"]) == 1
    assert "no sources to run" in capsys.readouterr().out


def test_missing_env_returns_1_without_running(monkeypatch, calls, capsys):
    monkeypatch.delenv("SUPABASE_URL")
    set_sources(monkeypatch, good=good)
    assert run.main([]) == 1
    assert calls["upsert"] == [] and "required" in capsys.readouterr().out


def test_empty_registry_returns_1(monkeypatch, calls):
    set_sources(monkeypatch)
    assert run.main([]) == 1


def test_dry_run_all_failed_returns_1_and_writes_nothing(monkeypatch, calls, capsys):
    monkeypatch.delenv("SUPABASE_URL")
    set_sources(monkeypatch, bad=bad, bad2=bad)
    assert run.main(["--dry-run"]) == 1
    assert calls["upsert"] == [] and calls["runs"] == []
    assert "FAILED" in capsys.readouterr().out


def test_stale_threshold_is_per_source(monkeypatch, calls):
    set_sources(monkeypatch, dpiit=good, bse=good, other=good)
    seen = {}
    monkeypatch.setattr(load, "stale_sources", lambda names, days, url, key: seen.setdefault(days, list(names)) and [])
    assert run.main([]) == 0
    assert seen == {30: ["dpiit"], 7: ["bse"], 3: ["other"]}


def test_stale_days_override_and_report_names_threshold(monkeypatch, calls, capsys):
    set_sources(monkeypatch, dpiit=good)
    monkeypatch.setattr(load, "stale_sources", lambda names, days, url, key: list(names))
    assert run.main([]) == 1
    assert "dpiit (30d)" in capsys.readouterr().out


def test_stale_thresholds_registry():
    assert sources.STALE_DAYS["dpiit"] == 30 and sources.STALE_DAYS["cbdt"] == 14 and sources.STALE_DAYS["bse"] == 7
    assert sources.STALE_DAYS_DEFAULT == 3
