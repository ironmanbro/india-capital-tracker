#!/usr/bin/env python3
"""Monthly net foreign buying of shares in South Korea and Brazil, from each central bank's balance of payments (official, free, US$ million). Upserts into peer_flows.
Taiwan, Thailand, Indonesia, Malaysia and the Philippines are left out: their sources forbid or block automated use (see supabase/migrations/20270107_peer_flows.sql).
Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY; ECOS_API_KEY (free Bank of Korea key; only a --dry-run may use the bank's public "sample" test key).
Usage: python pipeline/peer_flows.py [--from 2019-01] [--dry-run]   (a normal run refreshes the last 24 months, because both banks revise)"""
import calendar, datetime as dt, json, os, sys, time, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from load_supabase import post

FX = "Published in US dollars by the source; no conversion"
KOR = {"country": "South Korea", "source_url": "https://ecos.bok.or.kr/api/",
       "definition": "Balance of payments: net purchases of Korean equity securities by non-residents, all channels (Bank of Korea table 301Y013, item BOPF22100000)"}
BRA = {"country": "Brazil", "source_url": "https://dadosabertos.bcb.gov.br/dataset/22930-sgs",
       "definition": "Balance of payments: net portfolio investment by non-residents in shares traded in Brazil, all channels, without investment funds (Banco Central do Brasil series 22930)"}


def get(url):
    for n in range(3):
        try:
            return json.load(urllib.request.urlopen(url, timeout=40))
        except Exception as e:
            if n == 2: raise SystemExit(f"{url.split('/')[2]} did not answer: {type(e).__name__}")  # the URL can hold the key
            time.sleep(5)


def korea(start, end, key):
    out, at = {}, start
    while at <= end:                                                     # 10 months a call: the sample key's limit
        to = min((at[0] + (at[1] + 8) // 12, (at[1] + 8) % 12 + 1), end)
        j = get(f"https://ecos.bok.or.kr/api/StatisticSearch/{key}/json/en/1/10/301Y013/M/{at[0]}{at[1]:02d}/{to[0]}{to[1]:02d}/BOPF22100000")
        for r in j.get("StatisticSearch", {}).get("row", []):            # no rows: that month is not out yet
            if r["UNIT_NAME"].strip() != "Mil.U$" or "Liabilities" not in r["ITEM_NAME1"]: raise SystemExit("Bank of Korea changed the series, nothing loaded")
            if r["DATA_VALUE"] not in (None, ""): out[f"{r['TIME'][:4]}-{r['TIME'][4:]}"] = float(r["DATA_VALUE"])
        at = (to[0] + to[1] // 12, to[1] % 12 + 1)
        time.sleep(.5)
    return out


def brazil(start, end):
    j = get(f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.22930/dados?formato=json&dataInicial=01/{start[1]:02d}/{start[0]}&dataFinal=01/{end[1]:02d}/{end[0]}")
    return {f"{r['data'][6:]}-{r['data'][3:5]}": float(r["valor"]) for r in j if r["valor"] not in (None, "")}


def rows(meta, data, start):
    months = sorted(data)
    want = [f"{start[0] + (start[1] - 1 + i) // 12}-{(start[1] - 1 + i) % 12 + 1:02d}" for i in range(len(months))]
    if len(months) < 12 or months != want: raise SystemExit(f"{meta['country']}: incomplete answer, nothing loaded")
    return [{**meta, "period_end": f"{m}-{calendar.monthrange(int(m[:4]), int(m[5:]))[1]}", "frequency": "monthly", "net_local": data[m], "currency": "USD",
             "net_usd_m": data[m], "fx_rate": 1, "fx_source": FX, "fetched_at": dt.datetime.now(dt.timezone.utc).isoformat()} for m in months]


def main(a):
    t = dt.date.today()
    end = (t.year - (t.month == 1), t.month - 1 or 12)                   # last finished month
    start = tuple(map(int, a[a.index("--from") + 1].split("-"))) if "--from" in a else (end[0] - 2, end[1])
    key = os.environ.get("ECOS_API_KEY") or ("sample" if "--dry-run" in a else None)
    if not key: raise SystemExit("ECOS_API_KEY is not set, nothing loaded")
    out = rows(KOR, korea(start, end, key), start) + rows(BRA, brazil(start, end), start)
    if "--dry-run" in a: print(json.dumps(out)); return
    post(os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_SERVICE_ROLE_KEY"], "peer_flows", "country,period_end,frequency", out)
    print("loaded", len(out), "rows; latest", {r["country"]: r["period_end"] for r in out})


if __name__ == "__main__": main(sys.argv[1:])
