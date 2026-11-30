#!/usr/bin/env python3
"""Builds site/data/fdi-caps.json: sector-by-sector FDI caps and entry routes, taken from the Consolidated FDI Policy Circular of 2020
(DPIIT, effective 15 October 2020), paragraph 5.2, plus the land-border rule as restated by Press Note 2 (2026 Series), para 3.1.1.

Why a script: every row below was read by hand from the policy text, and this script re-checks each one against that text (the cap and the
route must appear next to the paragraph) and records the PDF page, so the lookup can link straight to the source. A typo fails the build.

Honest limits (also shown to users): the sector table is the 2020 text. Press Notes and FEMA rules issued since may have changed a sector.
Add such a change under "amendments" for the row (date, reference, URL, new cap/route, note) once you have read the official document;
the page then shows the amended figure and says which Press Note it comes from. Nothing is guessed.

  python pipeline/build_fdi_caps.py --pdf path/to/consolidated-fdi-policy-2020.pdf
"""
import argparse, datetime as dt, json, os, re, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT = os.path.join(ROOT, "site", "data", "fdi-caps.json")
POLICY_URL = "https://www.dpiit.gov.in/static/uploads/2025/07/6457fc2703ee6082366c4a958b6473a8.pdf"
PN2_URL = "https://www.dpiit.gov.in/static/uploads/2026/03/b9da5830b052c2f2d788593e97d07c63.pdf"
A, G = "auto", "gov"

# (para, sector, activity, cap text, cap %, route kind, route text, automatic-up-to %, search marker, note, tags)
ROWS = [
    ("5.2.1", "Agriculture and animal husbandry", "Floriculture, horticulture, vegetables and mushrooms under controlled conditions; seeds and planting material; animal husbandry, pisciculture, aquaculture, apiculture; services to these", "100%", 100, A, "Automatic", None, "5.2.1 AGRICULTURE", "FDI is not allowed in any other agricultural activity.", []),
    ("5.2.2.1", "Plantation", "Tea, coffee, rubber, cardamom, palm oil tree and olive oil tree plantations", "100%", 100, A, "Automatic", None, "5.2.2.1", "Prior State Government approval is needed for any future change in land use (5.2.2.2). FDI is not allowed in other plantation activity.", []),
    ("5.2.3.1", "Mining", "Mining and exploration of metal and non-metal ores incl. diamond, gold, silver (excluding titanium-bearing minerals)", "100%", 100, A, "Automatic", None, "5.2.3.1", "Subject to the Mines and Minerals (Development and Regulation) Act, 1957.", []),
    ("5.2.3.2", "Mining", "Coal and lignite: captive mining, coal processing plants, and coal sale mining under the Coal Mines (Special Provisions) Act, 2015", "100%", 100, A, "Automatic", None, "5.2.3.2", "", []),
    ("5.2.3.3", "Mining", "Mining and mineral separation of titanium-bearing minerals and ores, value addition and integrated activities", "100%", 100, G, "Government", None, "5.2.3.3", "Subject to sectoral regulation and further conditions (5.2.3.3.2).", []),
    ("5.2.4.1", "Petroleum and natural gas", "Oil and gas exploration, marketing, petroleum product and gas pipelines, LNG regasification, private-sector refining", "100%", 100, A, "Automatic", None, "5.2.4.1", "Subject to the existing sectoral policy and regulatory framework.", []),
    ("5.2.4.2", "Petroleum and natural gas", "Petroleum refining by public sector undertakings, without disinvestment or dilution of domestic equity in existing PSUs", "49%", 49, A, "Automatic", None, "5.2.4.2", "", []),
    ("5.2.5.2", "Manufacturing", "Retail trading, incl. e-commerce, of food products manufactured and/or produced in India", "100%", 100, G, "Government", None, "5.2.5.2", "Manufacturing in general is under the automatic route (5.2.5.1), subject to the FDI policy; this row is the food-retail exception.", []),
    ("5.2.6.1", "Defence", "Defence industry subject to an industrial licence under the IDR Act, 1951 and manufacture of small arms and ammunition under the Arms Act, 1959", "100%", 100, "mixed", "Automatic up to 74%; Government route beyond 74%", 74, "5.2.6.1", "Beyond 74% where it is likely to result in access to modern technology or for other reasons to be recorded.", ["defence"]),
    ("5.2.7.1.1", "Broadcasting: carriage services", "Teleports, Direct to Home, cable networks (MSOs digitalising networks), mobile TV, Headend-in-the-Sky", "100%", 100, A, "Automatic", None, "5.2.7.1.1", "", []),
    ("5.2.7.1.2", "Broadcasting: carriage services", "Other cable MSOs (not digitalising) and local cable operators", "100%", 100, A, "Automatic", None, "5.2.7.1.2", "", []),
    ("5.2.7.2.1", "Broadcasting: content services", "Terrestrial FM radio", "49%", 49, G, "Government", None, "5.2.7.2.1", "On terms specified by the Ministry of Information and Broadcasting.", []),
    ("5.2.7.2.2", "Broadcasting: content services", "Up-linking of news and current affairs TV channels", "49%", 49, G, "Government", None, "5.2.7.2.2", "", []),
    ("5.2.7.2.3", "Broadcasting: content services", "Uploading or streaming of news and current affairs through digital media", "26%", 26, G, "Government", None, "5.2.7.2.3", "", []),
    ("5.2.7.2.4", "Broadcasting: content services", "Up-linking of non-news TV channels; down-linking of TV channels", "100%", 100, A, "Automatic", None, "5.2.7.2.4", "", []),
    ("5.2.8.1", "Print media", "Newspapers and periodicals dealing with news and current affairs", "26%", 26, G, "Government", None, "5.2.8.1", "", []),
    ("5.2.8.2", "Print media", "Indian editions of foreign magazines dealing with news and current affairs", "26%", 26, G, "Government", None, "5.2.8.2", "", []),
    ("5.2.8.3", "Print media", "Publishing or printing of scientific and technical magazines, specialty journals and periodicals", "100%", 100, G, "Government", None, "5.2.8.3", "Subject to the legal framework and Ministry of Information and Broadcasting guidelines.", []),
    ("5.2.8.4", "Print media", "Facsimile edition of foreign newspapers", "100%", 100, G, "Government", None, "5.2.8.4 100%", "", []),
    ("5.2.9.1", "Civil aviation", "Airports, greenfield and existing", "100%", 100, A, "Automatic", None, "5.2.9.1", "", []),
    ("5.2.9.2", "Civil aviation", "Scheduled air transport service, domestic scheduled passenger airline, regional air transport service", "100%", 100, "mixed", "Automatic up to 49% (up to 100% for NRIs); Government route beyond 49%", 49, "5.2.9.2", "Substantial ownership and effective control must be with Indian nationals (note to 5.2.9.2).", []),
    ("5.2.9.2", "Civil aviation", "Non-scheduled air transport; helicopter and seaplane services requiring DGCA approval", "100%", 100, A, "Automatic", None, "5.2.9.2", "", []),
    ("5.2.9.3", "Civil aviation", "Ground handling services; maintenance and repair organisations; flying and technical training institutions", "100%", 100, A, "Automatic", None, "5.2.9.3", "Subject to sectoral regulation and security clearance.", []),
    ("5.2.10.1", "Construction development", "Townships, housing, built-up infrastructure, roads, bridges, hotels, hospitals, educational institutions", "100%", 100, A, "Automatic", None, "5.2.10.1", "", []),
    ("5.2.11", "Industrial parks", "Industrial parks, new and existing", "100%", 100, A, "Automatic", None, "5.2.11 INDUSTRIAL", "Other conditions are in Annexure-7.", []),
    ("5.2.12", "Satellites", "Satellites: establishment and operation", "100%", 100, G, "Government", None, "5.2.12 SATELLITES", "Subject to Department of Space / ISRO sectoral guidelines.", ["space"]),
    ("5.2.13", "Private security agencies", "Private security agencies", "74%", 74, "mixed", "Automatic up to 49%; Government route beyond 49% and up to 74%", 49, "5.2.13 PRIVATE", "", []),
    ("5.2.14", "Telecom", "Telecom services incl. Telecom Infrastructure Providers Category-I", "100%", 100, "mixed", "Automatic up to 49%; Government route beyond 49%", 49, "5.2.14 TELECOM", "", []),
    ("5.2.15.1", "Trading", "Cash and carry wholesale trading and wholesale trading, incl. sourcing from MSEs", "100%", 100, A, "Automatic", None, "5.2.15.1", "", []),
    ("5.2.15.2", "Trading", "E-commerce activities", "100%", 100, A, "Automatic", None, "5.2.15.2 E-COMMERCE", "Only business-to-business e-commerce, and the marketplace model (5.2.15.2.1 and 5.2.15.2.3).", []),
    ("5.2.15.3", "Trading", "Single brand product retail trading", "100%", 100, A, "Automatic", None, "5.2.15.3 SINGLE", "Subject to conditions in 5.2.15.3.", []),
    ("5.2.15.4", "Trading", "Multi brand retail trading", "51%", 51, G, "Government", None, "5.2.15.4 MULTI", "Subject to conditions in 5.2.15.4, incl. a minimum foreign investment amount.", []),
    ("5.2.15.5", "Trading", "Duty free shops", "100%", 100, A, "Automatic", None, "5.2.15.5 DUTY", "", []),
    ("5.2.16", "Railway infrastructure", "Construction, operation and maintenance of suburban corridors, high-speed trains, dedicated freight lines, rolling stock, electrification, signalling, terminals, mass rapid transport", "100%", 100, A, "Automatic", None, "5.2.16 RAILWAY", "Subject to Ministry of Railways guidelines; FDI beyond 49% in sensitive areas goes to the Cabinet Committee on Security.", []),
    ("5.2.17.1", "Asset reconstruction companies", "Asset reconstruction companies registered with RBI under the SARFAESI Act, 2002", "100%", 100, A, "Automatic", None, "5.2.17.1", "", []),
    ("5.2.18.1", "Banking: private sector", "Private sector banks", "74%", 74, "mixed", "Automatic up to 49%; Government route beyond 49% and up to 74%", 49, "5.2.18.1", "", []),
    ("5.2.19.1", "Banking: public sector", "Public sector banks under the Banking Companies (Acquisition and Transfer of Undertakings) Acts, 1970/80, incl. State Bank of India", "20%", 20, G, "Government", None, "5.2.19.1", "", []),
    ("5.2.20.1", "Credit information companies", "Credit information companies", "100%", 100, A, "Automatic", None, "5.2.20.1", "", []),
    ("5.2.21.1", "Securities market infrastructure", "Stock exchanges, commodity exchanges, depositories and clearing corporations", "49%", 49, A, "Automatic", None, "5.2.21.1", "In compliance with SEBI Regulations.", []),
    ("5.2.22.1", "Insurance", "Insurance company", "49%", 49, A, "Automatic", None, "5.2.22.1", "As written in the 2020 policy. The Insurance Act and later amendments may differ: check the amendments note.", []),
    ("5.2.22.2", "Insurance", "Insurance intermediaries: brokers, re-insurance brokers, consultants, corporate agents, TPAs, surveyors and loss assessors", "100%", 100, A, "Automatic", None, "5.2.22.2", "", []),
    ("5.2.23", "Pension", "Pension sector", "49%", 49, A, "Automatic", None, "5.2.23 PENSION", "", []),
    ("5.2.24.1", "Power exchanges", "Power exchanges registered under the CERC (Power Market) Regulations, 2010", "49%", 49, A, "Automatic", None, "5.2.24.1", "", []),
    ("5.2.25", "White label ATM operations", "White label ATM operations", "100%", 100, A, "Automatic", None, "5.2.25 WHITE", "", []),
    ("5.2.26.1", "Other financial services", "Financial services regulated by RBI, SEBI, IRDA, PFRDA, NHB or another notified financial sector regulator", "100%", 100, A, "Automatic", None, "5.2.26.1", "Financial services outside those listed need prior Government approval.", []),
    ("5.2.27.1", "Pharmaceuticals", "Pharmaceuticals: greenfield", "100%", 100, A, "Automatic", None, "5.2.27.1", "", []),
    ("5.2.27.2", "Pharmaceuticals", "Pharmaceuticals: brownfield", "100%", 100, "mixed", "Automatic up to 74%; Government route beyond 74%", 74, "5.2.27.2", "Manufacture of medical devices is automatic up to 100% (note to 5.2.27).", []),
]

LAND_BORDER = {
    "title": "Investors from countries sharing a land border with India",
    "source": "Press Note No. 2 (2026 Series), DPIIT, amending para 3.1.1 of the Consolidated FDI Policy Circular of 2020 (first notified as Press Note 3 (2020) dated 17.04.2020)",
    "url": PN2_URL,
    "rules": [
        {"para": "3.1.1(a)", "text": "An entity or a citizen of a country which shares land border with India, or where the beneficial owner of an investment into India is a citizen of any such country, can invest only under the Government route. A citizen of Pakistan or an entity incorporated in Pakistan can invest, only under the Government route, in sectors/activities other than defence, space, atomic energy and sectors/activities prohibited for foreign investment."},
        {"para": "3.1.1(b)", "text": "If a transfer of ownership of any existing or future FDI in an entity in India, directly or indirectly, results in the beneficial ownership falling within the restriction in 3.1.1(a), that change in beneficial ownership needs prior Government approval."},
        {"para": "3.1.1(c)", "text": "'Beneficial owner' has the meaning in Section 2(1)(fa) of the Prevention of Money-laundering Act, 2002 and is determined under Rule 9(3) of the PML Rules, 2005. Beneficial ownership is treated as vested in a land-border country if its citizens or entities can, directly or indirectly, individually or together, hold rights above the Rule 9(3) thresholds over the investor entity, exercise control over it, or exercise ultimate effective control over the investee."},
        {"para": "3.1.1(d)", "text": "Investments from an investor entity with any direct or indirect ownership by a citizen or entity of such a country, that do not need prior Government approval under this paragraph, are subject to a reporting requirement in the format laid down by DPIIT in its Standard Operating Procedure."},
    ],
}


def pages_of(pdf):
    txt = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True, check=True).stdout
    return txt.split("\f")


def find(pages, marker, start_page=8):
    """(page number, page text) of the first body occurrence of the marker, skipping the table of contents."""
    m = re.compile(r"^\s*" + re.escape(marker).replace(r"\ ", r"\s+"), re.M)
    for i, t in enumerate(pages):
        if i + 1 >= start_page and m.search(t):
            return i + 1, t, m.search(t).start()
    return None, None, None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pdf", required=True, help="the Consolidated FDI Policy 2020 PDF, downloaded from DPIIT")
    ap.add_argument("--out", default=OUT)
    a = ap.parse_args()
    pages, rows, bad = pages_of(a.pdf), [], []
    for (para, sector, act, cap, pct, kind, route, upto, marker, note, tags) in ROWS:
        pg, text, pos = find(pages, marker)
        if not pg:
            bad.append(f"{para}: marker {marker!r} not found in the policy text"); continue
        window = (text[pos:pos + 2600] + (pages[pg] if pg < len(pages) else "")[:900])
        window_flat = re.sub(r"\s+", " ", window)
        if cap not in window_flat:
            bad.append(f"{para}: cap {cap} not found near the paragraph")
        if kind in (A, "mixed") and "Automatic" not in window_flat:
            bad.append(f"{para}: 'Automatic' not found near the paragraph")
        if kind in (G, "mixed") and "Government" not in window_flat:
            bad.append(f"{para}: 'Government' not found near the paragraph")
        rows.append({"id": f"{para}-{len(rows) + 1}", "para": para, "sector": sector, "activity": act, "cap": cap, "capPct": pct, "routeKind": kind, "route": route,
                     "autoUpTo": upto, "note": note, "tags": tags, "page": pg, "amendments": []})
    if bad:
        print("\n".join(bad), file=sys.stderr); sys.exit(1)
    doc = {"version": 1, "generated": dt.date.today().isoformat(),
           "policy": {"title": "Consolidated FDI Policy Circular of 2020 (DPIIT), effective 15 October 2020", "url": POLICY_URL, "paragraph": "5.2 Permitted sectors",
                      "asOf": "2020-10-15", "warning": "These caps and routes are as printed in the 2020 policy. Press Notes and FEMA rules issued since then may have changed a sector. Check DPIIT's Press Notes and the RBI Master Direction before relying on a figure."},
           "landBorder": LAND_BORDER,
           "links": {"rbiMasterDirection": "https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=11200&Mode=0", "ndiRules": "https://www.rbi.org.in/Scripts/Fema.aspx"},
           "rows": rows}
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
    print(f"{len(rows)} rows written to {a.out}; every cap and route was found next to its paragraph in the policy text")


if __name__ == "__main__":
    main()
