import os, json, requests, pandas as pd
from io import StringIO

BASE = "https://www.fpi.nsdl.co.in/web/StaticReports/Fortnightly_Sector_wise_FII_Investment_Data/FIIInvestSector_{}.html"
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
     "Accept": "text/html,*/*;q=0.8", "Accept-Encoding": "gzip, deflate"}

def fetch_sector(stamp="Oct152026"):
    html = requests.get(BASE.format(stamp), headers=H, timeout=40).text
    df = pd.read_html(StringIO(html), header=None)[0]
    head = df.index[df[0].astype(str).str.startswith("Sr")][0] + 1      # 4 header rows since Aug 2024, 3 before
    keep = [c for c in df.columns if df.iloc[head:, c].notna().any()]
    df = df[keep]
    names = []
    for c in df.columns:
        parts = []
        for r in range(head):
            v = df.iloc[r][c]
            if pd.notna(v) and str(v).strip() not in parts:
                parts.append(str(v).strip())
        names.append("_".join(parts))
    body = df.iloc[head:].copy()
    body.columns = names
    return body.astype(object).fillna("").to_dict(orient="records")

def fortnight_stamps(n=14, today=None):
    """NSDL publishes one report per fortnight, ending on the 15th and on the last day of each month. Newest first, none after today."""
    import calendar, datetime as dt
    today = today or dt.date.today()
    out, y, m = [], today.year, today.month
    while len(out) < n and y >= 2020:
        for d in (calendar.monthrange(y, m)[1], 15):
            day = dt.date(y, m, d)
            if day <= today:
                out.append((day, f"{calendar.month_abbr[m]}{d:02d}{y}"))
        m -= 1
        if m == 0:
            m, y = 12, y - 1
    return out[:n]


def fetch_history(n=14, fetch=None):
    """The newest reports NSDL has, newest first: [{'stamp', 'as_of', 'rows'}]. A fortnight that is not published or does not parse is skipped."""
    fetch = fetch or fetch_sector
    out = []
    for day, stamp in fortnight_stamps(n):
        # NSDL usually spells June and July out in the file name (June152026), but not always (Jul152026)
        names = [stamp, stamp.replace("Jun", "June").replace("Jul", "July")] if day.month in (6, 7) else [stamp]
        for name in names:
            try:
                rows = fetch(name)
            except Exception as e:                   # not published yet, or the page changed: skip it, keep the rest
                print(f"  skipped {name}: {type(e).__name__}", flush=True)
                continue
            if rows:
                out.append({"stamp": name, "as_of": day.isoformat(), "rows": rows})
                break
    return out


if __name__ == "__main__":
    hist = fetch_history()
    assert hist, "no NSDL sector report could be read"
    os.makedirs("data", exist_ok=True)
    rows = hist[0]["rows"]                           # the latest report, in the same shape as before
    with open("data/fpi_sector_allocations.json", "w") as f:
        json.dump(rows, f, indent=2)
    with open("data/fpi_sector_history.json", "w") as f:                    # every fortnight, one row per sector, tagged with its date
        json.dump([{**r, "_as_of": h["as_of"], "_stamp": h["stamp"]} for h in hist for r in h["rows"]], f)
    print(len(rows), "rows in the latest report (", hist[0]["stamp"], ");", len(hist), "fortnights kept;", len(rows[0]), "cols")
    print(list(rows[0])); print(rows[0]); print(rows[-1])
