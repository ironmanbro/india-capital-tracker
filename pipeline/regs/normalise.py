"""Normalise raw regulation items into rows for the events review queue.

The regexes below are ported from supabase/functions/regs/index.ts and must
stay in step with it (ORDERS, RULE_DOCS, REG_TERMS, MORE_TERMS, INSTRUMENTS,
docType). Collect wide: the daily review decides final scope.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from .common import RawItem

I = re.IGNORECASE

RULE_DOCS = re.compile(r"\b(circular|master circular|master direction|regulations?,? 20\d\d|\(amendment\)|amendment regulations|notification|consultation paper|press note|a\.\s?p\.\s?\(dir series\)|fema|foreign exchange management|framework|guidelines|directions?)\b", I)
ORDERS = re.compile(r"\b(order|adjudicat|settlement order|recovery|show cause|exemption order|in the matter of|interim|confirmatory|penalty|appeal|section 35a|sahakar\w*|co-operative bank|variable rate (reverse )?repo|uapa|sanctions list|lead bank)\b", I)
MORE_TERMS = re.compile(r"\b(custodian|designated depository|\bddps?\b|beneficial owner|kyc|offshore derivative|p-?notes?|\bnri|\boci\b|external commercial borrow|\becb\b|fully accessible route|voluntary retention route|sectoral cap|foreign investment|non-resident|cross-border|\blrs\b|liberalised remittance)", I)
REG_TERMS = re.compile(r"\b(fpis?|foreign portfolio|fvcis?|foreign venture|fdi|foreign direct investment|ndi rules|non-debt instruments|odi|overseas investment|overseas direct investment|press note|gift city|gift-city|ifsc|international financial services cent|investment limits?|foreign liabilities and assets|direct investment entit|a\.\s?p\.\s?\(dir series\)|foreign exchange management \((non-debt|overseas))", I)
# Python-side additions (wider collection): PMLA, tax, debt.
EXTRA_TERMS = re.compile(r"\b(pmla|prevention of money laundering|tax(es|ation)?|debt)\b", I)

INSTRUMENTS: list[tuple[str, re.Pattern]] = [
    ("FPI", re.compile(r"\bfpis?\b|foreign portfolio", I)),
    ("FVCI", re.compile(r"\bfvcis?\b|foreign venture", I)),
    ("FDI", re.compile(r"\bfdi\b|foreign direct investment|direct investment entit|foreign liabilities and assets|ndi rules|non-debt instruments|press note", I)),
    ("ODI", re.compile(r"\bodi\b|overseas (direct )?investment", I)),
    ("GIFT City", re.compile(r"gift[ -]city|\bifsc\b|international financial services cent", I)),
]

_TRACKING = re.compile(r"^(utm_.*|fbclid|gclid|mc_cid|mc_eid)$", I)
_SUPERSEDES = re.compile(r"\b(?:in supersession of|supersedes|superseding|supersession of)\b", I)
# A reference is either "A.P. (DIR Series) Circular No. 12[/2023-24]" or a slash-separated code such as
# SEBI/HO/AFD/2023/12 or RBI/2023-24/45 (may start with a digit; must contain a letter so dates like 5/1/2023 are skipped).
_REF = re.compile(r"A\.\s?P\.\s?\(DIR Series\)\s+Circular\s+No\.?\s*\d+(?:/\d{4}-\d{2,4})?|[A-Za-z0-9][A-Za-z0-9.\-&]*(?:/[A-Za-z0-9.\-()&]+)+")


def canonical_url(url: str) -> str:
    parts = urlsplit(url.strip())
    query = urlencode([(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if not _TRACKING.match(k)])
    path = parts.path.rstrip("/")
    host = parts.netloc.lower()
    if host == "rbi.org.in" or host.endswith(".rbi.org.in"):
        path = path.lower()  # RBI's IIS paths are case-insensitive (scripts/ vs Scripts/); other hosts keep case
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), path, query, ""))


def doc_type(title: str) -> str:
    if re.search(r"consultation paper", title, I):
        return "consultation paper"
    if re.search(r"master direction", title, I):
        return "master direction"
    if re.search(r"press note", title, I):
        return "press note"
    if re.search(r"\bcircular\b|a\.\s?p\.\s?\(dir series\)", title, I):
        return "circular"
    if re.search(r"notification|regulations?,? 20\d\d|amendment", title, I):
        return "notification"
    return "other"


def supersession_hints(text: str, own: str | None = None) -> list[str]:
    """Reference numbers named after a supersession phrase, verbatim, in order (never the document's own number)."""
    out: list[str] = []
    own_l = (own or "").strip().lower()
    for m in _SUPERSEDES.finditer(text or ""):
        for ref in _REF.findall(text[m.end(): m.end() + 200]):
            ref = ref.rstrip(".-")
            if ref.lower() == own_l or not any(c.isalpha() for c in ref) or ref in out:
                continue
            out.append(ref)
    return out


def _in_scope(title: str, blob: str) -> bool:
    return not ORDERS.search(title) and bool(
        RULE_DOCS.search(title) or REG_TERMS.search(blob) or MORE_TERMS.search(blob) or EXTRA_TERMS.search(blob))


def to_event_row(item: RawItem) -> dict | None:
    title, summary = (item.title or "").strip(), (item.summary or "").strip()[:600]
    if not title or not item.url:
        return None
    blob = f"{title} {summary}"
    if not _in_scope(title, blob):
        return None
    url = canonical_url(item.url)
    key = f"{item.source}:{url}"
    pub = item.published
    return {
        "dedup_key": key, "title_key": key, "source": item.source, "source_name": item.regulator,
        "url": url, "title": title, "summary": summary or None,
        "published_at": datetime(pub.year, pub.month, pub.day, tzinfo=timezone.utc).isoformat() if pub else None,
        "event_type": "regulation", "event_types": ["regulation"], "classifier": "rules",
        "priority": 3, "confidence": 0.5, "region": "india", "regulator": item.regulator,
        "doc_type": doc_type(title),
        "instruments": [n for n, re_ in INSTRUMENTS if re_.search(blob)],
        "issued_on": pub.isoformat() if pub else None, "query_tag": "regulation",
        "reg_number": item.number, "supersedes_hint": supersession_hints(blob, item.number),
    }
