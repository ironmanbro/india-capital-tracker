import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from regs import load, seed
from regs.normalise import canonical_url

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
    assert r["dedup_key"] == "seed:" + canonical_url(r["url"]) and r["title_key"] == r["dedup_key"]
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
    monkeypatch.setattr(load, "find_events", lambda urls, url, key: [])
    monkeypatch.setattr(load, "upsert_events", lambda rows, url, key: calls.append((len(rows), url)) or len(rows))
    monkeypatch.setenv("SUPABASE_URL", "http://sb.test")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "k")
    assert seed.main(["--apply", "--yes"]) == 0
    assert calls == [(len(RAW), "http://sb.test")]
    assert "k" not in capsys.readouterr().out.replace("rows", "")


def _write(tmp_path, rows):
    p = tmp_path / "s.json"
    p.write_text(json.dumps(rows))
    return str(p)


def _bad(**kw):
    return dict(RAW[0], **kw)


@pytest.mark.parametrize("mut", [
    {"url": "https://www.sebi.gov.in.evil.com/x", "dedup_key": "seed:https://www.sebi.gov.in.evil.com/x"},
    {"url": "https://notsebi.gov.in/x", "dedup_key": "seed:https://notsebi.gov.in/x"},
    {"url": "http://www.sebi.gov.in/x", "dedup_key": "seed:http://www.sebi.gov.in/x"},
    {"issued_on": "2026-13-45"},
    {"verified_on": ""},
    {"summary": "One. Two. Three."},
    {"summary": ""},
    {"reg_status": "bogus"},
    {"classifier": "rules"},
    {"instruments": ["Crypto"]},
    {"dedup_key": "seed:https://www.sebi.gov.in/other"},
    {"title_key": "different"},
    {"verification": None},
])
def test_load_rows_rejects(tmp_path, mut):
    with pytest.raises(ValueError):
        seed.load_rows(_write(tmp_path, [_bad(**mut)]))


def test_load_rows_rejects_non_dict_element_and_empty(tmp_path):
    with pytest.raises(ValueError):
        seed.load_rows(_write(tmp_path, [RAW[0], "oops"]))
    with pytest.raises(ValueError):
        seed.load_rows(_write(tmp_path, []))


def test_superseded_needs_status_evidence(tmp_path):
    sup = next(r for r in RAW if r["reg_status"] == "superseded")
    v = {k: x for k, x in sup["verification"].items() if k != "status_evidence"}
    with pytest.raises(ValueError):
        seed.load_rows(_write(tmp_path, [dict(sup, verification=v)]))


def test_duplicate_keys_rejected_by_loader(tmp_path):
    with pytest.raises(ValueError, match="duplicate"):
        seed.load_rows(_write(tmp_path, [RAW[0], RAW[0]]))


def test_loaded_rows_leak_no_verification_material():
    rows = seed.load_rows(str(PATH))
    for row, raw in zip(rows, RAW):
        assert set(row) == set(raw) - {"verification"}
        v = raw["verification"]
        blob = json.dumps(row)
        for secret in [v.get("status_basis"), (v.get("status_evidence") or {}).get("quote")]:
            assert not secret or secret not in blob


def test_seed_keys_differ_from_collector_keys_but_share_canonical_url():
    # a collector row for the same document is "<source>:<canonical url>"; the pre-apply check finds it by url
    for r in RAW:
        assert r["dedup_key"] != f"{r['source']}:{canonical_url(r['url'])}"
        assert canonical_url(r["url"]).lower() == r["url"].lower() or "rbi.org.in" not in r["url"]


def _env(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "http://sb.test")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "k")


def test_apply_updates_existing_rows_and_inserts_the_rest(monkeypatch, capsys):
    rows = seed.load_rows(str(PATH))
    vrr = next(r for r in rows if r.get("match_url") and "12228" in r["url"])
    swagat = next(r for r in rows if "swagat" in r["url"])
    existing = [{"id": 37174, "url": vrr["match_url"][0], "dedup_key": "rbi:x"},
                {"id": 30641, "url": swagat["url"], "dedup_key": "sebi:y"}]
    monkeypatch.setattr(load, "find_events", lambda urls, url, key: existing)
    patched, inserted = [], []
    monkeypatch.setattr(load, "patch_event", lambda i, f, url, key: patched.append((i, f)))
    monkeypatch.setattr(load, "upsert_events", lambda r, url, key: inserted.extend(r) or len(r))
    _env(monkeypatch)
    assert seed.main(["--apply", "--yes"]) == 0
    assert {i for i, _ in patched} == {37174, 30641}
    assert len(inserted) == len(RAW) - 2
    f = dict(patched)[37174]
    assert f["classifier"] == "review" and f["reg_status"] == "superseded" and f["verified_on"]
    assert f["event_type"] == "regulation" and f["topics"] and f["url"] == vrr["url"] and f["title"] == vrr["title"]
    assert "duplicate_of" not in f
    assert not {"dedup_key", "title_key", "source", "source_name", "match_url"} & set(f)
    assert all("match_url" not in r and r["dedup_key"].startswith("seed:") for r in inserted)
    assert f"{len(RAW) - 2} inserted, 2 updated" in capsys.readouterr().out


def test_plan_prefers_own_dedup_key_then_lowest_id(monkeypatch):
    rows = seed.load_rows(str(PATH))
    r0 = rows[0]
    found = [{"id": 9, "url": r0["url"], "dedup_key": "sebi:a"}, {"id": 5, "url": r0["url"], "dedup_key": "sebi:b"},
             {"id": 7, "url": r0["url"], "dedup_key": r0["dedup_key"]}]
    monkeypatch.setattr(load, "find_events", lambda *a: found)
    ins, upd = seed.plan([r0], "u", "k")
    assert ins == [] and upd[0][1]["id"] == 7
    found[2]["dedup_key"] = "z"
    assert seed.plan([r0], "u", "k")[1][0][1]["id"] == 5


def test_dry_run_reports_insert_update_split(monkeypatch, capsys):
    monkeypatch.setattr(load, "find_events", lambda urls, url, key: [{"id": 1, "url": RAW[0]["url"], "dedup_key": "x"}])
    _env(monkeypatch)
    assert seed.main(["--dry-run"]) == 0
    assert f"{len(RAW) - 1} inserts, 1 updates" in capsys.readouterr().out


def test_match_url_covers_the_three_known_rbi_documents():
    ids = {r["reg_number"] or r["title"][:30]: r for r in RAW if r.get("match_url")}
    assert len(ids) == 3
    assert all(host_ok(u) for r in ids.values() for u in r["match_url"])


def test_bad_match_url_rejected(tmp_path):
    bad = dict(RAW[0], match_url=["https://evil.example.com/x"])
    p = tmp_path / "s.json"
    p.write_text(json.dumps([bad]), encoding="utf-8")
    with pytest.raises(ValueError):
        seed.load_rows(str(p))


def test_swagat_title_has_opening_quote():
    t = next(r["title"] for r in RAW if "swagat" in r["url"])
    assert t.startswith("\u201c") and t.count("\u201d") == 1


def test_pmla_rules_not_tagged_fdi_fvci():
    r = next(r for r in RAW if "PMLA_2005" in r["url"])
    assert "FDI" not in r["instruments"] and "FVCI" not in r["instruments"]


def test_pn3_summary_has_no_supersession_claim():
    r = next(r for r in RAW if "c7586a2dee" in r["url"])
    assert "supersede" not in r["summary"].lower() and "subsume" not in r["summary"].lower()
    assert r["reg_status"] == "unknown"


def test_existing_urls_queries_in_chunks(monkeypatch):
    import io
    seen = []

    class Resp(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            pass

    def fake(req, timeout=0):
        seen.append(req.full_url)
        return Resp(json.dumps([{"url": "https://www.sebi.gov.in/a"}]).encode())
    monkeypatch.setattr(load.urllib.request, "urlopen", fake)
    out = load.existing_urls([f"https://www.sebi.gov.in/{i}" for i in range(45)] + ["https://www.sebi.gov.in/a"], "http://x", "K")
    assert len(seen) == 3 and out == {"https://www.sebi.gov.in/a"}
    assert all("/rest/v1/events?" in u and "K" not in u for u in seen)


def test_find_events_queries_in_chunks_and_patch_event(monkeypatch):
    import io
    seen = []

    class Resp(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            pass

    def fake(req, timeout=0):
        seen.append((req.method, req.full_url))
        return Resp(json.dumps([{"id": 1, "url": "u", "dedup_key": "d"}]).encode() if req.method == "GET" else b"")
    monkeypatch.setattr(load.urllib.request, "urlopen", fake)
    out = load.find_events([f"https://www.sebi.gov.in/{i}" for i in range(45)], "http://x", "K")
    assert len(out) == 3 and all(m == "GET" and "K" not in u for m, u in seen)
    load.patch_event(7, {"a": 1}, "http://x", "K")
    assert seen[-1] == ("PATCH", "http://x/rest/v1/events?id=eq.7")


def test_plan_follows_duplicate_to_surviving_row_and_never_clears_link(monkeypatch):
    rows = seed.load_rows(str(PATH))
    d = next(r for r in rows if "id=13779" in r["url"])
    assert any("Id=13778" in u for u in d["match_url"])
    # production: 114196 (Id=13779) is a duplicate of 114197 (Id=13778)
    found = [{"id": 114196, "url": d["match_url"][1], "dedup_key": "rbi:a", "duplicate_of": 114197}]
    monkeypatch.setattr(load, "find_events", lambda *a: found)
    ins, upd = seed.plan([d], "u", "k")
    assert [e["id"] for _, e in upd if _ is d] == [114197]
    found.append({"id": 114197, "url": d["match_url"][0], "dedup_key": "rbi:b", "duplicate_of": None})
    ins, upd = seed.plan([d], "u", "k")
    assert upd[0][1]["id"] == 114197 and ins == []
    patched = []
    monkeypatch.setattr(load, "patch_event", lambda i, f, url, key: patched.append((i, f)))
    monkeypatch.setattr(load, "upsert_events", lambda *a: 0)
    monkeypatch.setenv("SUPABASE_URL", "http://sb.test"); monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "k")
    monkeypatch.setattr(load, "find_events", lambda *a: found)
    assert seed.main(["--apply", "--yes"]) == 0
    assert all("duplicate_of" not in f for _, f in patched) and 114196 not in {i for i, _ in patched}
