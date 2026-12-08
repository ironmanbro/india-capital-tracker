import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from regs import load, seed

PATH = Path(seed.__file__).parent / "seed" / "fpi_core.json"
RAW = json.loads(PATH.read_text(encoding="utf-8")) if PATH.exists() else []
TOPICS = {"Registration", "KYC/AML", "Investment limits", "Debt routes", "FEMA", "Tax", "Custody & settlement",
          "Derivatives & P-notes", "Disclosure", "GIFT City", "Reporting", "Other"}
INSTR = {"FPI", "FDI", "FVCI", "ODI", "GIFT City"}
DOMAINS = ("sebi.gov.in", "rbi.org.in", "fiuindia.gov.in", "incometaxindia.gov.in", "incometax.gov.in", "dpiit.gov.in",
           "indiacode.nic.in", "egazette.gov.in", "dea.gov.in", "ifsca.gov.in", "nsdl.co.in", "cdslindia.com",
           "nseindia.com", "bseindia.com")


def host_ok(url):
    p = urlsplit(url)
    h = p.hostname or ""
    return p.scheme == "https" and any(h == d or h.endswith("." + d) for d in DOMAINS)


def words(s):
    return {w for w in re.findall(r"[a-z]{4,}", s.lower())}


def test_seed_file_exists_and_nonempty():
    assert RAW, "fpi_core.json missing or empty"


@pytest.mark.parametrize("r", RAW, ids=lambda r: r.get("reg_number") or r["title"][:40])
def test_entry_fields(r):
    assert r["title"].strip() and r["regulator"].strip()
    assert host_ok(r["url"]), r["url"]
    date.fromisoformat(r["issued_on"])
    date.fromisoformat(r["verified_on"])
    assert set(r["topics"]) and set(r["topics"]) <= TOPICS
    assert r["instruments"] and set(r["instruments"]) <= INSTR
    assert r["reg_status"] in {"unknown", "current", "amended", "superseded"}
    assert r["classifier"] == "review" and r["event_type"] == "regulation" and r["event_types"] == ["regulation"]
    assert r["region"] == "india" and r["priority"] == 3 and r["confidence"] == 1.0 and r["query_tag"] == "seed"
    assert r["dedup_key"] == "seed:" + r["url"]
    assert r["source"] in {"sebi", "rbi", "fiu", "cbdt", "dpiit", "ifsca", "nsdl", "cdsl", "nse", "bse"}
    assert r["summary"].strip() and len(re.findall(r"[.!?](?:\s|$)", r["summary"])) <= 2
    v = r["verification"]
    assert v["fetched_on"] and v["checked_fields"]
    ev = v["evidence"]
    assert ev.strip() and len(ev) <= 200
    assert words(ev) & words(r["title"]), "evidence shares no words with title"
    if r["reg_status"] == "current":
        assert ev.strip()
    if r["reg_status"] == "superseded":
        assert v.get("status_evidence", {}).get("quote"), "superseded needs the official statement"


def test_no_duplicate_dedup_keys():
    keys = [r["dedup_key"] for r in RAW]
    assert len(keys) == len(set(keys))


def test_fema_20r_only_as_superseded():
    for r in RAW:
        if "FEMA 20(R)" in r["title"] or "FEMA 20(R)" in (r.get("reg_number") or "") or "Resident Outside India) Regulations, 2017" in r["title"]:
            assert r["reg_status"] == "superseded"


def test_load_rows_strips_verification():
    rows = seed.load_rows(str(PATH))
    assert len(rows) == len(RAW) and all("verification" not in r for r in rows)


def test_load_rows_rejects_bad_domain(tmp_path):
    bad = dict(RAW[0], url="https://example.com/x", dedup_key="seed:https://example.com/x")
    p = tmp_path / "b.json"
    p.write_text(json.dumps([bad]))
    with pytest.raises(ValueError):
        seed.load_rows(str(p))


def test_load_rows_rejects_bad_topic(tmp_path):
    p = tmp_path / "b.json"
    p.write_text(json.dumps([dict(RAW[0], topics=["Nonsense"])]))
    with pytest.raises(ValueError):
        seed.load_rows(str(p))


@pytest.fixture
def no_network(monkeypatch):
    def boom(*a, **k):
        raise AssertionError("network called")
    monkeypatch.setattr(load, "upsert_events", boom)
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)


def test_apply_without_env_exits_nonzero(no_network):
    assert seed.main(["--apply", "--yes"]) != 0


def test_apply_without_yes_exits_nonzero(no_network, monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "http://x")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "k")
    assert seed.main(["--apply"]) != 0


def test_no_mode_exits_nonzero(no_network):
    assert seed.main([]) != 0


def test_dry_run_prints_count_and_writes_nothing(no_network, capsys):
    assert seed.main(["--dry-run"]) == 0
    out = capsys.readouterr().out
    assert f"{len(RAW)} rows" in out


def test_apply_with_all_guards_calls_upsert(monkeypatch, capsys):
    calls = []
    monkeypatch.setattr(load, "upsert_events", lambda rows, url, key: calls.append((len(rows), url)) or len(rows))
    monkeypatch.setenv("SUPABASE_URL", "http://sb.test")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "k")
    assert seed.main(["--apply", "--yes"]) == 0
    assert calls == [(len(RAW), "http://sb.test")]
    assert "k" not in capsys.readouterr().out.replace("rows", "")
