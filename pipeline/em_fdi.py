#!/usr/bin/env python3
"""FDI into India and other large emerging markets, from the World Bank (free, no key). Writes site/data/em-fdi.json for the Country pages.
Net inflows on the balance-of-payments basis, so they are lower than DPIIT's gross equity figures. Usage: python pipeline/em_fdi.py [out file]"""
import json, sys, time, urllib.request

CODES = ["IND", "CHN", "BRA", "IDN", "MEX", "VNM", "MYS", "THA", "TUR", "ZAF"]
NAMES = {"TUR": "Türkiye", "VNM": "Vietnam"}
FROM = 2015
URL = "https://api.worldbank.org/v2/country/{}/indicator/BX.KLT.DINV.CD.WD?format=json&per_page=1000&date={}:{}"

def main():
    url = URL.format(";".join(CODES), FROM, time.gmtime().tm_year)
    for n in range(3):
        try:
            meta, rows = json.load(urllib.request.urlopen(url, timeout=40)); break
        except Exception as e:
            if n == 2: raise SystemExit(f"World Bank did not answer: {e}")
            time.sleep(5)
    data = {}
    for r in rows:
        if r["value"] is not None: data.setdefault(r["countryiso3code"], {"name": NAMES.get(r["countryiso3code"], r["country"]["value"]), "y": {}})["y"][r["date"]] = round(r["value"] / 1e6)
    years = sorted(data.get("IND", {}).get("y", {}))
    # The page compares one year across countries, so a half-loaded answer must not replace the good file.
    if set(data) != set(CODES) or len(years) < 5: raise SystemExit("incomplete answer, file left as it was")
    out = {"source": "World Bank, World Development Indicators, BX.KLT.DINV.CD.WD", "updated": meta["lastupdated"], "unit": "US$ million",
           "rows": [{"c": c, "name": data[c]["name"], "y": dict(sorted(data[c]["y"].items()))} for c in CODES]}
    with open(sys.argv[1] if len(sys.argv) > 1 else "site/data/em-fdi.json", "w", encoding="utf-8", newline="\n") as f: json.dump(out, f, ensure_ascii=False, separators=(",", ":")); f.write("\n")
    print("years", years[0], "to", years[-1])

if __name__ == "__main__": main()
