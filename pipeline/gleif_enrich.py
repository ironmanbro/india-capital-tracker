#!/usr/bin/env python3
"""Look up Legal Entity Identifiers (LEI), registered addresses and parent entities for investors, from GLEIF's free public API
(https://api.gleif.org/api/v1/lei-records, CC0 data, no key). Writes site/data/lei.json for the investor tear sheets.

Rules that keep it honest and polite:
  * A record is accepted only when the investor's name, cleaned the way the database cleans it (norm_name), equals the
    legal name GLEIF holds. No fuzzy matching: a missing LEI is better than a wrong one. Misses are recorded as misses.
  * Results are cached on disk (hits 30 days, misses 7 days), so reruns cost nothing and never repeat a lookup.
  * One request per 1.1 seconds (GLEIF allows 60 a minute); on HTTP 429 the run stops cleanly and keeps what it has.

Usage:
  python pipeline/gleif_enrich.py --names names.txt            # one investor name per line
  python pipeline/gleif_enrich.py --from-supabase              # holders with 1%+ stakes, FPI register names, most-named investors
  python pipeline/gleif_enrich.py --names names.txt --max 50   # at most 50 network lookups this run
"""
import argparse, datetime as dt, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
CACHE = os.environ.get("GLEIF_CACHE") or os.path.join(os.path.dirname(__file__), "cache", "gleif_cache.json")
OUT = os.path.join(ROOT, "site", "data", "lei.json")
API = "https://api.gleif.org/api/v1"
HIT_DAYS, MISS_DAYS, GAP = 30, 7, 1.1
SUFFIX = r"\b(ltd|limited|inc|llc|llp|plc|pte|pcc|vcc|the|co|corp|corporation|sa|ag|nv|bv|fund|funds|trust|lp)\b"


def norm_name(t):
    """Same cleaning as the database function norm_name()."""
    t = re.sub(r"[^a-z0-9]+", " ", str(t or "").lower())
    return re.sub(r"\s+", " ", re.sub(SUFFIX, " ", t)).strip()


def today():
    return dt.date.today().isoformat()


def load_cache():
    try:
        with open(CACHE, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_cache(c):
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(CACHE, "w", encoding="utf-8") as f:
        json.dump(c, f, ensure_ascii=False, indent=1, sort_keys=True)


def fresh(entry):
    try:
        age = (dt.date.today() - dt.date.fromisoformat(entry["checked_on"])).days
    except (KeyError, ValueError):
        return False
    return age < (HIT_DAYS if entry.get("lei") else MISS_DAYS)


class Stop(Exception):
    pass


_last = [0.0]


def get(path):
    """GET a GLEIF URL, one request per GAP seconds. Returns parsed JSON, or None on 404."""
    wait = GAP - (time.time() - _last[0])
    if wait > 0:
        time.sleep(wait)
    req = urllib.request.Request(path if path.startswith("http") else API + path, headers={"Accept": "application/vnd.api+json", "User-Agent": "indian-capital-tracker-lei/1.0"})
    for attempt in range(3):
        _last[0] = time.time()
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 429:
                raise Stop("GLEIF rate limit (429): stopping; run again later, the cache keeps what was found")
            if e.code >= 500 and attempt < 2:
                time.sleep(3 * (attempt + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
            time.sleep(3 * (attempt + 1))


def addr(a):
    if not a:
        return None
    lines = [x for x in (a.get("addressLines") or []) if x]
    return {k: v for k, v in {"lines": lines, "city": a.get("city"), "region": a.get("region"), "country": a.get("country"), "postalCode": a.get("postalCode")}.items() if v}


def shape(rec):
    a, e = rec["attributes"], rec["attributes"]["entity"]
    return {"lei": a["lei"], "legalName": (e.get("legalName") or {}).get("name"), "jurisdiction": e.get("jurisdiction"), "category": e.get("category"),
            "entityStatus": e.get("status"), "registrationStatus": (a.get("registration") or {}).get("status"),
            "legalAddress": addr(e.get("legalAddress")), "headquarters": addr(e.get("headquartersAddress"))}


def parent(lei, which):
    """Direct or ultimate parent, if the entity reports one. None when it reports none or an exception."""
    d = get(f"/lei-records/{lei}/{which}")
    rec = (d or {}).get("data")
    if not rec or isinstance(rec, list):
        return None
    p = shape(rec)
    return {"lei": p["lei"], "legalName": p["legalName"], "jurisdiction": p["jurisdiction"]}


def lookup(name):
    """One investor name -> an accepted GLEIF record or None."""
    want = norm_name(name)
    if not want:
        return None
    seen = set()
    for variant in (name.strip(), name.strip().upper()):
        if variant in seen:
            continue
        seen.add(variant)
        d = get("/lei-records?" + urllib.parse.urlencode({"filter[entity.legalName]": variant, "page[size]": 10}, safe="[]."))
        for rec in (d or {}).get("data", []):
            s = shape(rec)
            if norm_name(s["legalName"]) == want and s["registrationStatus"] in ("ISSUED", "PENDING_TRANSFER", "PENDING_ARCHIVAL", "LAPSED"):
                s["matchedBy"] = "legal name, exact after cleaning"
                s["directParent"] = parent(s["lei"], "direct-parent")
                s["ultimateParent"] = parent(s["lei"], "ultimate-parent")
                return s
    return None


def names_from_supabase(limit_top=400):
    base = "https://india-capital-tracker.ironmanbro.workers.dev/sb/rest/v1/"
    key = re.search(r'const KEY = "([^"]+)"', open(os.path.join(ROOT, "site", "index.html"), encoding="utf-8").read()).group(1)

    def page(q):
        out, off = [], 0
        while True:
            req = urllib.request.Request(f"{base}{q}&limit=1000&offset={off}", headers={"apikey": key, "User-Agent": "indian-capital-tracker-lei/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                rows = json.load(r)
            out += rows
            if len(rows) < 1000:
                return out
            off += 1000
    # Most useful first: holders of 1%+ stakes, then the most-named investors in the stories, then the rest of the FPI register.
    holders = sorted({r["holder"] for r in page("shareholdings?select=holder&pct=gte.1")})
    counts = {}
    for r in page("stories?select=investor&investor=not.is.null&flow_kind=eq.capital"):
        counts[r["investor"]] = counts.get(r["investor"], 0) + 1
    top = [n for n, _ in sorted(counts.items(), key=lambda x: -x[1])[:limit_top]]
    reg = sorted({r["registry_name"] for r in page("holder_registry?select=registry_name") if r.get("registry_name")})
    return [n for n in dict.fromkeys(holders + top + reg) if n and len(n) > 2]


def write_out(cache, out):
    entries = [{"names": sorted({v["input"]}), **{x: y for x, y in v.items() if x not in ("input", "checked_on")}, "checkedOn": v["checked_on"]} for v in cache.values() if v.get("lei")]
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"version": 1, "generated": today(), "source": "GLEIF public API (api.gleif.org), CC0", "entries": sorted(entries, key=lambda e: e["legalName"] or "")}, f, ensure_ascii=False, indent=1)
    return len(entries)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--names", help="text file, one investor name per line")
    ap.add_argument("--from-supabase", action="store_true", help="read investor names from the public database")
    ap.add_argument("--max", type=int, default=400, help="most network lookups this run (default 400)")
    ap.add_argument("--out", default=OUT)
    a = ap.parse_args()
    names = []
    if a.names:
        names += [l.strip() for l in open(a.names, encoding="utf-8") if l.strip()]
    if a.from_supabase:
        names += names_from_supabase()
    if not names:
        ap.error("give --names FILE and/or --from-supabase")
    cache, done, spent, stopped = load_cache(), 0, 0, None
    uniq = {}
    for n in names:
        uniq.setdefault(norm_name(n), n)          # one lookup per cleaned name
    for k, n in uniq.items():
        if not k:
            continue
        if k in cache and fresh(cache[k]):
            continue
        if spent >= a.max:
            break
        try:
            rec = lookup(n)
        except Stop as e:
            stopped = str(e)
            break
        except Exception as e:                    # a network error on one name must not lose the others
            print(f"  skipped {n!r}: {e}", file=sys.stderr)
            continue
        spent += 1
        cache[k] = {**(rec or {"lei": None}), "input": n, "checked_on": today()}
        if spent % 10 == 0:
            save_cache(cache); write_out(cache, a.out)
        if spent % 50 == 0:
            print(f"  {spent} looked up, {sum(1 for v in cache.values() if v.get('lei'))} with an LEI so far", flush=True)
    save_cache(cache)
    n_lei = write_out(cache, a.out)
    print(f"{len(uniq)} names · {spent} looked up now · {n_lei} with an LEI in the cache" + (f" · {stopped}" if stopped else ""))


if __name__ == "__main__":
    main()
