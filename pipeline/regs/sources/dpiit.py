"""DPIIT FDI Press Notes via the WordPress JSON API behind dpiit.gov.in (Orders and Notices category)."""
from __future__ import annotations

import re
from datetime import datetime

from .. import common
from ..common import RawItem

API = "https://www.dpiit.gov.in/cms/wp-json/"
LIST_URL = (API + "document/documents?document_category=orders-and-notices"
            "&limit=30&page=1&sort=acf&order=DESC&search=press+note")
FILES_URL = API + "post-page/post?id="
_NUM = re.compile(r"Press Note\s+(\d+)\s*\((\d{4})\)", re.I)


def _first_file_id(post: dict) -> int | None:
    for f in (post.get("acf_data") or {}).get("file") or []:
        if f.get("file"):
            return f["file"][0]
    return None


def parse(payload) -> list[RawItem]:
    try:
        posts = payload["list"]["posts"]
        files = {a["ID"]: ((a.get("acf_data") or {}).get("pdf") or {}).get("url")
                 for a in payload["files"]["posts"]}
    except (KeyError, TypeError):
        raise ValueError("layout changed")
    items = []
    for p in posts:
        title = (p.get("post_title") or "").strip()
        url = files.get(_first_file_id(p))
        if not url and p.get("post_slug"):
            url = f"https://www.dpiit.gov.in/documents/{p['post_slug']}"
        if not title or not url or not url.startswith("https://"):
            continue
        try:
            published = datetime.strptime((p.get("acf_data") or {}).get("date") or "", "%d/%m/%Y").date()
        except ValueError:
            published = None
        m = _NUM.search(title)
        items.append(RawItem("dpiit", "DPIIT", title, url, "", published,
                             f"Press Note {m.group(1)} ({m.group(2)} Series)" if m else None))
    if not items:
        raise ValueError("layout changed")
    return items


def fetch() -> list[RawItem]:
    lst = common.get(LIST_URL).json()
    ids = [i for i in (_first_file_id(p) for p in lst.get("posts") or []) if i]
    files = common.get(FILES_URL + ",".join(map(str, ids))).json() if ids else {}
    return parse({"list": lst, "files": files})
