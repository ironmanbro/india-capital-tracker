"""macro.js: rupee forward premia history (own fx_fwd table), and market context from Yahoo Finance: US 10-year yield, dollar index, India VIX, and the India ETFs INDA and EPI.
Premia and USD/INR come from the project's tables and are required. The Yahoo series are optional: if Yahoo fails, that part is left empty and the page hides it."""
import datetime as dt, json, urllib.parse, urllib.request
from common import get, paged, built_stamp, BuildError

YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/%s?range=1y&interval=1d"
SERIES = {"us10y": "^TNX", "dxy": "DX-Y.NYB", "vix": "^INDIAVIX", "inda": "INDA", "epi": "EPI"}

def yahoo(sym):
    req = urllib.request.Request(YAHOO % urllib.parse.quote(sym), headers={"User-Agent": "Mozilla/5.0"})
    r = json.load(urllib.request.urlopen(req, timeout=40))["chart"]["result"][0]
    q = r["indicators"]["quote"][0]; out = []
    for t, c, v in zip(r["timestamp"], q["close"], q["volume"]):
        if c is None: continue
        out.append([dt.datetime.fromtimestamp(t, dt.UTC).date().isoformat(), round(c, 4), v or 0])
    return out

def build():
    out = {}
    # --- forward premia, annualised %, weekly (last row of each ISO week) since 2018
    rows = paged("fx_fwd?select=day,tenor,premia_pct&tenor=in.(1M,3M,12M)&order=day.asc")
    by = {}
    for r in rows:
        if r["premia_pct"] is None: continue
        by.setdefault(r["tenor"], {})[r["day"]] = r["premia_pct"]
    def weekly(m):
        wk = {}
        for d, v in sorted(m.items()):
            y, w, _ = dt.date.fromisoformat(d).isocalendar(); wk[(y, w)] = [d, round(v, 3)]
        return list(wk.values())
    out["fwd"] = {k: weekly(by.get(k, {})) for k in ("1M", "3M", "12M")}
    if min(len(v) for v in out["fwd"].values()) < 52: raise BuildError("forward premia history is too short")
    last = out["fwd"]["12M"][-1][0]
    if (dt.date.today() - dt.date.fromisoformat(last)).days > 45: raise BuildError("forward premia are stale: " + last)
    # --- USD/INR (FBIL), one year
    fx = get("fx_ref?select=day,rate&ccy=eq.USD&order=day.desc&limit=260")
    out["usdinr"] = [[r["day"], r["rate"]] for r in sorted(fx, key=lambda r: r["day"])]
    # --- Yahoo series (optional)
    mk, failed = {}, []
    for k, sym in SERIES.items():
        try:
            s = yahoo(sym)
            if len(s) < 100: raise ValueError("only %d rows" % len(s))
            mk[k] = s
        except Exception as e:                       # noqa: BLE001
            failed.append(k); print("warn  macro: %s (%s) skipped: %r" % (k, sym, e))
    out["mkt"] = {k: [[d, c] for d, c, _ in s] for k, s in mk.items() if k in ("us10y", "dxy", "vix")}
    etf = {}
    for k in ("inda", "epi"):
        if k not in mk: continue
        s = mk[k]; base = s[0][1]
        etf[k] = dict(px=[[d, round(c / base * 100, 2)] for d, c, _ in s], last=s[-1][1], asof=s[-1][0],
                      traded=[[d, round(c * v / 1e6, 1)] for d, c, v in s])      # US$ mn traded per day
    out["etf"] = etf
    out["failed"] = failed
    out["built"] = built_stamp()
    return "ICT_MACRO", out
