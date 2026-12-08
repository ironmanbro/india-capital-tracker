from datetime import date

from regs.common import RawItem
from regs.normalise import canonical_url, doc_type, supersession_hints, to_event_row


def test_canonical_url_strips_tracking_fragment_slash():
    assert canonical_url("https://x.gov.in/a/?utm_source=z#top") == "https://x.gov.in/a"


def test_row_matches_edge_function_shape():
    row = to_event_row(RawItem("fiu", "FIU-IND", "Guidelines on KYC for FPIs",
                               "https://x.gov.in/a", "", date(2026, 12, 1)))
    key = "fiu:https://x.gov.in/a"
    assert row["dedup_key"] == key and row["title_key"] == key
    assert row["event_type"] == "regulation" and row["event_types"] == ["regulation"]
    assert row["classifier"] == "rules" and row["priority"] == 3 and row["confidence"] == 0.5
    assert row["region"] == "india"
    assert row["issued_on"] == "2026-12-01"
    assert isinstance(row["published_at"], str) and row["published_at"].startswith("2026-12-01")
    assert row["query_tag"] == "regulation"
    assert row["source_name"] == "FIU-IND" and row["regulator"] == "FIU-IND"
    assert "FPI" in row["instruments"]
    assert row["reg_number"] is None and row["supersedes_hint"] == []


def test_enforcement_orders_dropped():
    item = RawItem("sebi", "SEBI", "Order in the matter of X Ltd", "https://x.gov.in/o")
    assert to_event_row(item) is None


def test_undated_item_kept():
    row = to_event_row(RawItem("fiu", "FIU-IND", "Guidelines on KYC for FPIs", "https://x.gov.in/a"))
    assert row is not None and row["issued_on"] is None and row["published_at"] is None


def test_supersession_hints():
    t = "in supersession of Circular No. SEBI/HO/AFD/2023/12 dated Jan 5, 2023"
    assert supersession_hints(t) == ["SEBI/HO/AFD/2023/12"]
    assert supersession_hints("A plain circular with no such phrase SEBI/HO/X/1") == []


def test_doc_type_cases():
    assert doc_type("Consultation Paper on X") == "consultation paper"
    assert doc_type("Master Direction - Y") == "master direction"
    assert doc_type("Press Note 3 (2020 Series)") == "press note"
    assert doc_type("Circular on Z") == "circular"
    assert doc_type("Amendment Regulations, 2026") == "notification"
    assert doc_type("Something else") == "other"
