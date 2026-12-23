"""News headlines about rule changes for foreign investors and custodians that are proposed or announced.

These are media reports, not official documents: they are stored as plain news, and the database view rule_news
(migration 20261227) picks the ones the site shows under "Rules on the way".
"""
from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from datetime import timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote

from .. import common

QUERIES = (
    'SEBI (FPI OR "foreign portfolio" OR FVCI) (proposes OR draft OR "consultation paper" OR norms OR rules)',
    'SEBI (custodian OR custodians OR DDP) (proposes OR draft OR "consultation paper" OR norms OR rules)',
    'RBI (FPI OR NRI OR "non-resident" OR "foreign investors") (draft OR proposes OR norms OR rules OR limit)',
    '(CBDT OR DPIIT OR "finance ministry") ("foreign investors" OR FPI OR FDI OR "non-residents") (rules OR norms OR draft OR tax)',
)
_WHO = re.compile(r"\b(sebi|rbi|reserve bank|cbdt|dpiit|finance ministry|govt|government|cabinet|budget)\b", re.I)
_WHOM = re.compile(r"\b(fpis?|foreign portfolio|foreign investors?|fvcis?|custodians?|fdi|foreign direct|nris?|ocis?|ddps?|non-?residents?|p-notes?)\b", re.I)
_RULE = re.compile(r"\b(rules?|norms?|framework|limits?|caps?|kyc|disclosures?|registration|onboarding|tax|ltcg|circular|regulations?|settlement|route|guidelines|treaty|paperwork)\b", re.I)


def _key(title: str) -> str:
    """The same key as normKey in supabase/functions/ingest/index.ts, so one story is never stored twice."""
    return "news:" + re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", title.lower())).strip()[:140]


def parse(xml: str) -> list[dict]:
    rows = []
    for it in ET.fromstring(xml).iter("item"):
        source = (it.findtext("source") or "").strip()
        title = " ".join((it.findtext("title") or "").split())
        if source and title.endswith(f" - {source}"):
            title = title[: -len(source) - 3]
        url = (it.findtext("link") or "").strip()
        if not url.startswith("https://") or not (_WHO.search(title) and _WHOM.search(title) and _RULE.search(title)):
            continue
        try:
            pub = parsedate_to_datetime(it.findtext("pubDate") or "").astimezone(timezone.utc).isoformat()
        except (TypeError, ValueError):
            continue
        rows.append({"dedup_key": _key(title), "title_key": _key(title), "source": "news", "source_name": source or None,
                     "url": url, "title": title, "published_at": pub, "event_type": "irrelevant", "classifier": "rules",
                     "priority": 0, "query_tag": "rule_news"})
    return rows


def fetch() -> list[dict]:
    rows, errors = [], []
    for q in QUERIES:
        try:
            r = common.get(f"https://news.google.com/rss/search?q={quote(q + ' when:7d')}&hl=en-IN&gl=IN&ceid=IN:en")
            if r.status_code != 200:
                raise RuntimeError(f"HTTP {r.status_code}")
            rows += parse(r.text)
        except Exception as e:  # one refused search must not lose the others
            errors.append(f"{type(e).__name__}: {e}")
    if len(errors) == len(QUERIES):
        raise RuntimeError("; ".join(errors)[:400])
    return rows
