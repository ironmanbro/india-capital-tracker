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


def test_canonical_url_lowercases_scheme_and_host_only():
    assert canonical_url("HTTPS://WWW.SEBI.GOV.IN/Legal/Circular-X.PDF/") == "https://www.sebi.gov.in/Legal/Circular-X.PDF"


def test_canonical_url_keeps_non_tracking_params():
    assert canonical_url("https://x.gov.in/a?id=7&utm_medium=m&fbclid=z") == "https://x.gov.in/a?id=7"


def test_out_of_scope_item_dropped():
    assert to_event_row(RawItem("nse", "NSE", "Trading holiday for Diwali", "https://x.gov.in/h")) is None


def test_extra_terms_pmla_tax_debt_kept():
    for t in ("Amendment to PMLA rules", "Changes in Taxation of gains", "Debt limits for investors"):
        assert to_event_row(RawItem("fiu", "FIU-IND", t, "https://x.gov.in/" + t.split()[0])) is not None, t


def test_supersession_multiple_refs_and_digit_led_and_ap_dir():
    t = ("in supersession of SEBI/HO/AFD/2023/12 and RBI/2023-24/45 and "
         "A.P. (DIR Series) Circular No. 12/2022-23 dated 5/1/2023")
    assert supersession_hints(t) == ["SEBI/HO/AFD/2023/12", "RBI/2023-24/45",
                                     "A.P. (DIR Series) Circular No. 12/2022-23"]
    assert supersession_hints("supersedes 20/SEBI/2023-24 circular") == ["20/SEBI/2023-24"]


def test_supersession_excludes_own_number():
    t = "This circular SEBI/HO/X/9 supersedes SEBI/HO/X/1 and SEBI/HO/X/9"
    assert supersession_hints(t, "sebi/ho/x/9") == ["SEBI/HO/X/1"]
    row = to_event_row(RawItem("sebi", "SEBI", "Circular SEBI/HO/X/9 on FPI; supersedes SEBI/HO/X/1",
                               "https://x.gov.in/c", number="SEBI/HO/X/9"))
    assert row["supersedes_hint"] == ["SEBI/HO/X/1"]


def test_canonical_url_lowercases_path_only_for_rbi():
    from regs.normalise import canonical_url
    a = canonical_url("https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=1&Mode=0")
    assert a == canonical_url("https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=1&Mode=0")
    assert "/scripts/notificationuser.aspx" in a and "Id=1" in a
    assert canonical_url("https://www.sebi.gov.in/Legal/X_1.html") == "https://www.sebi.gov.in/Legal/X_1.html"
