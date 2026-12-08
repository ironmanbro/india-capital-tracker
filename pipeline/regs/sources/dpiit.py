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
_NUM = re.compile(r"Press Note\s+\d+\s*\(\d{4}(?:\s*Series)?\)", re.I)


def _first_file_id(post) -> int | None:
    if not isinstance(post, dict):
        return None
    acf = post.get("acf_data")
    files = acf.get("file") if isinstance(acf, dict) else None
    for f in files if isinstance(files, list) else []:
        ids = f.get("file") if isinstance(f, dict) else None
        if isinstance(ids, list) and ids:
            return ids[0]
    return None


def parse(payload) -> list[RawItem]:
    try:
        posts = payload["list"]["posts"]
        files = {a["ID"]: ((a.get("acf_data") or {}).get("pdf") or {}).get("url")
                 for a in payload["files"]["posts"] if isinstance(a, dict)}
    except (KeyError, TypeError, AttributeError):
        raise ValueError("layout changed")
    items, seen = [], set()
    for p in posts:
        if not isinstance(p, dict):
            continue
        title = (p.get("post_title") or "").strip()
        url = files.get(_first_file_id(p))  # only a file URL the API itself returned; none is constructed
        if not title or not isinstance(url, str) or not url.startswith("https://") or url in seen:
            continue
        seen.add(url)
        try:
            published = datetime.strptime((p.get("acf_data") or {}).get("date") or "", "%d/%m/%Y").date()
        except ValueError:
            published = None
        m = _NUM.search(title)
        items.append(RawItem("dpiit", "DPIIT", title, url, "", published,
                             m.group(0) if m else None))
    if not items:
        raise ValueError("layout changed")
    return items


def fetch() -> list[RawItem]:
    lst = common.get(LIST_URL).json()
    posts = lst.get("posts") if isinstance(lst, dict) else None
    ids = [i for i in (_first_file_id(p) for p in posts) if i] if isinstance(posts, list) else []
    files = common.get(FILES_URL + ",".join(map(str, ids))).json() if ids else {}
    return parse({"list": lst, "files": files})
