"""The weekly email: builds it from the public tables. send_digest.py --weekly runs it and does any sending.

One week is Monday to Sunday (IST). Every figure is read, never guessed: a request that fails, or data that is too old, stops the build with Stop.
A section with nothing in it is left out."""
import html, re
from datetime import date, datetime, timedelta

class Stop(Exception): """Do not build: the reason is the message."""

dmy = lambda d: f"{d.day} {d:%b %Y}"
day = lambda s: date.fromisoformat(s[:10])

# Same rules as the site (TENTATIVE, GENERIC_PARTY, isNamedDeal, isOneDeal in site/index.html): no "eyeing", no totals, no bids.
TENTATIVE = re.compile(r"\b(eyes|eyeing|mulls?|weighs?|explor(es|ing)|consider(s|ing)|in talks|final leg|up for sale|may (buy|sell|invest|acquire|change))\b", re.I)
GENERIC = re.compile(r"^(indian|overseas|foreign|resident|non-resident|domestic|global(?! infrastructure partners)|total|all)\b|\b(entities|investors|residents|aifs|remittances|companies)$", re.I)
NOT_ONE = re.compile(r"\b(rises?|falls?|jumps?|surges?|declines?)\b.{0,40}\d(\.\d+)?\s?%|\b(anchor demand|demand for|bids worth|oversubscri\w+|remittances|net fdi|fdi (in|out)flows?|(indian|india's) (firms|companies) invest)\b", re.I)
AMOUNT = re.compile(r"(?:\b(?:up to|about|around|nearly|over|more than)\s+)?(₹|\brs\.?|\binr|us\$|\$|\busd)\s*(\d[\d,]*\.?\d*)\s*(lakh\s+cr(?:ore)?|crores?|cr|billion|bn|b|million|mn|m)\b", re.I)
UNIT_M = {"b": 1000, "m": 1}  # US$ or rupee millions, by first letter; crore and lakh crore are handled below

def reported(row, fx):
    """(amount as reported, US$ million), or None. The words are used only if they agree with the stored amount within 15%:
    a headline can also carry a valuation or a different total."""
    stored = float(row["amount_usd_m"])
    for text in (row.get("amount_text"), row["title"]):
        for m in AMOUNT.finditer(html.unescape(text or "")):
            u = m[3].lower(); n = float(m[2].replace(",", ""))
            millions = n * (1e6 if u.startswith("lakh") else 10 if u.startswith("c") else UNIT_M[u[0]])
            usd = millions if "$" in m[1] or m[1].lower() == "usd" else millions / fx
            if abs(usd - stored) <= 0.15 * stored: return m[0].strip(), usd
    return None

def top_deals(rows, fx):
    found = []
    for r in rows:
        inv, tgt, title = (r.get("investor") or "").strip(), (r.get("target") or "").strip(), r["title"]
        if r["deal_stage"] not in ("agreed", "completed") or r.get("flow_kind") == "presence" or r["event_type"] == "regulation": continue
        if TENTATIVE.search(title) and not re.search(r"\bto (invest|buy|acquire)\b", title, re.I): continue
        if not inv or not tgt or GENERIC.search(inv) or GENERIC.search(tgt) or NOT_ONE.search(title): continue
        amt = reported(r, fx)
        if amt: found.append((amt[1], amt[0], r))
    seen, out = set(), []
    for usd, text, r in sorted(found, key=lambda x: -x[0]):  # one line per company and direction: a news total and its exchange rows are the same deal
        key = (" ".join(re.sub(r"[^a-z0-9]+|\b(limited|ltd|private|pvt|inc)\b", " ", r["target"].lower()).split()[:2]), r["event_type"])
        if key not in seen: seen.add(key); out.append((text, r))
    return out[:5]

def flow_week(rows, monday, label):
    rows = [r for r in rows if monday <= day(r["day"]) < monday + timedelta(7)]
    if len(rows) < 3: raise Stop(f"only {len(rows)} days of foreign-fund flows for the {label} of {dmy(monday)}")
    usd = [r["net_usd_m"] for r in rows]
    return {"cr": sum(float(r["net_cr"]) for r in rows), "usd": None if None in usd else sum(map(float, usd)), "n": len(rows),
            "first": min(day(r["day"]) for r in rows), "last": max(day(r["day"]) for r in rows)}

def collect(get, now):
    """Reads and checks everything. `now` is an aware IST datetime; `get` takes a PostgREST path."""
    today = now.date(); near = today - timedelta(5); mon = near - timedelta(near.weekday())  # Saturday to Thursday: the week just ended
    prev, end = mon - timedelta(7), mon + timedelta(7)
    ist = lambda d: f"{d - timedelta(1)}T18:30:00Z"
    flows = get(f"fpi_flows?select=day,net_cr,net_usd_m&route=eq.Total&segment=eq.Total&day=gte.{prev}&day=lt.{end}&order=day")
    if not flows or day(flows[-1]["day"]) < mon + timedelta(3): raise Stop(f"foreign-fund flows stop at {flows[-1]['day'] if flows else 'nothing'}; the week of {dmy(mon)} is not complete")
    this, before = flow_week(flows, mon, "week"), flow_week(flows, prev, "week")
    newest = get("stories?select=published_at&published_at=not.is.null&order=published_at.desc&limit=1")
    if not newest or day(newest[0]["published_at"]) < min(today, end) - timedelta(2): raise Stop(f"the newest story is from {newest[0]['published_at'][:10] if newest else 'nowhere'}")
    priced = [f for f in flows if f["net_usd_m"]]
    fx = sum(abs(float(f["net_cr"])) for f in priced) * 10 / (sum(abs(float(f["net_usd_m"])) for f in priced) or 1)
    if not 60 < fx < 140: raise Stop(f"the rupee rate implied by the flow table is {fx:.1f}")
    deals = get(f"stories?select=title,url,published_at,source_name,investor,target,amount_usd_m,amount_text,deal_stage,flow_kind,event_type&published_at=gte.{ist(mon)}&published_at=lt.{ist(end)}&deal_stage=in.(agreed,completed)&event_type=neq.regulation&amount_usd_m=gt.0&order=amount_usd_m.desc&limit=1000")
    sectors = get("fpi_sector_latest?select=as_of,sector,net_equity_inr_cr,net_equity_usd_mn,source_url&sector=not.in.(Others,Diversified)&order=net_equity_inr_cr.desc")
    if sectors and (today - day(sectors[0]["as_of"])).days > 30: raise Stop(f"sector figures stop at the fortnight ending {sectors[0]['as_of']}")
    alerts = {a["sector"]: a for a in get("fpi_sector_alerts?select=kind,as_of,sector,direction,streak_fortnights")}
    rules, titles = [], set()
    # A consultation paper is a proposal, not a rule change. IFSCA rules are not covered by the site.
    for r in get(f"stories?select=title,url,regulator,issued_on,doc_type,instruments&event_type=eq.regulation&issued_on=gte.{mon}&issued_on=lt.{end}&order=priority.desc,issued_on.desc&limit=100"):
        if r["regulator"] == "IFSCA" or r["instruments"] == ["GIFT City"] or r["title"].lower() in titles or "consultation" in (r["doc_type"] or "").lower() or re.search(r"\b(consultation paper|draft|public comments)\b", r["title"], re.I): continue
        titles.add(r["title"].lower()); rules.append(r)
    ahead = get(f"index_events?select=day,provider,event,url,source&day=gt.{today}&order=day&limit=3")
    return {"mon": mon, "this": this, "prev": before, "deals": top_deals(deals, fx), "sectors": sectors, "alerts": alerts, "rules": rules[:3], "ahead": ahead}

def sections(d, fmt_cr, fmt_usd, site):
    """(summary, [(heading, note, [(text, detail, url)])]) in plain text; render() does all the escaping."""
    t, p = d["this"], d["prev"]
    span = lambda w: f"{w['first'].day} {w['first']:%b}" + f" to {dmy(w['last'])}"
    money = lambda w: fmt_cr(w["cr"]) + (f" ({fmt_usd(w['usd'])})" if w["usd"] is not None else "")
    bare = lambda w: money(w).replace("+", "").replace("−", "")
    did = lambda w: ("bought", "buying") if w["cr"] >= 0 else ("sold", "selling")
    summary = f"Foreign funds {did(t)[0]} a net {bare(t)} of Indian securities in the week, after {did(p)[1]} a net {bare(p)} the week before."
    out = [("Foreign funds", "All segments: shares, debt and the rest. Net figures from NSDL.", [
        (f"This week: {money(t)}", f"{span(t)}, {t['n']} reporting days", f"{site}/?tab=flows"),
        (f"Previous week: {money(p)}", f"{span(p)}, {p['n']} reporting days", f"{site}/?tab=flows")])]
    if d["deals"]:
        out.append(("Top deals", "Agreed or completed, with a clear amount. Amounts as reported; news reports are not independently verified.", [
            (r["title"], f"{text} · {r['deal_stage'].capitalize()} · {r['source_name']}, {dmy((datetime.fromisoformat(r['published_at']) + timedelta(hours=5, minutes=30)).date())}", r["url"]) for text, r in d["deals"]]))
    if d["sectors"]:
        end = day(d["sectors"][0]["as_of"]); fortnight = f"{1 if end.day == 15 else 16} to {dmy(end)}"
        def line(s):
            a = d["alerts"].get(s["sector"]); more = ""
            if a and a["as_of"] == s["as_of"]: more = f", {a['streak_fortnights']} fortnights of {a['direction']} in a row" if a["kind"] == "streak" else f", switched to {a['direction']}"
            return (f"{s['sector']}: {fmt_cr(s['net_equity_inr_cr'])} ({fmt_usd(s['net_equity_usd_mn'])})", fortnight + more, s["source_url"])
        for head, rows in (("Most bought sectors", [s for s in d["sectors"] if s["net_equity_inr_cr"] > 0][:3]), ("Most sold sectors", [s for s in d["sectors"][::-1] if s["net_equity_inr_cr"] < 0][:3])):
            if rows: out.append((head, f"Shares only, net, in the fortnight {fortnight}. NSDL.", [line(s) for s in rows]))
    if d["rules"]: out.append(("Rule changes", "", [(r["title"], f"{r['regulator'] or 'Regulator'}, issued {dmy(day(r['issued_on']))}", r["url"]) for r in d["rules"]]))
    if d["ahead"]: out.append(("Dates ahead", "Taken from news reports, so they can change.", [(f"{e['provider']}: {e['event']}", f"Expected {dmy(day(e['day']))} · {e['source']}", e["url"]) for e in d["ahead"]]))
    return summary, out

CSS = """:root{color-scheme:light dark;supported-color-schemes:light dark}
body{margin:0;padding:0;background:#ffffff;color:#111827}.w{max-width:600px;margin:0 auto;padding:20px 16px;font:16px/1.5 -apple-system,'Segoe UI',Roboto,Arial,sans-serif;overflow-wrap:anywhere}
h1{font-size:20px;line-height:1.3;margin:0 0 12px}h2{font-size:17px;margin:28px 0 4px}ul{list-style:none;margin:0;padding:0}li{padding:10px 0;border-bottom:1px solid #d1d5db}
a{color:#1d4ed8}.s{color:#4b5563;font-size:14px;margin:0}
@media (prefers-color-scheme:dark){body{background:#0b111b!important;color:#f1f5f9!important}a{color:#93c5fd!important}.s{color:#a8b3c4!important}li{border-color:#334155!important}}"""

def render(d, stop_url, fmt_cr, fmt_usd, site):
    """(subject, html, plain text). All stored text is escaped here; only http(s) links are kept."""
    esc = lambda s: html.escape(html.unescape(str(s)))  # some headlines are stored with entities such as &#038;
    link = lambda u: u.strip() if re.match(r"https?://", (u or "").strip(), re.I) else site
    summary, secs = sections(d, fmt_cr, fmt_usd, site)
    title = f"Indian Capital Tracker: week of {dmy(d['mon'])}"
    why = "You get this because you switched on the weekly email on Indian Capital Tracker."
    note = "A personal project. Not investment advice. Check the original source before relying on any item."
    body = "".join(f"<h2>{esc(h)}</h2>" + (f'<p class="s">{esc(n)}</p>' if n else "") + "<ul>" + "".join(
        f'<li><a href="{html.escape(link(u))}">{esc(t)}</a><p class="s">{esc(s)}</p></li>' for t, s, u in items) + "</ul>" for h, n, items in secs)
    page = (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">'
            f'<meta name="supported-color-schemes" content="light dark"><title>{esc(title)}</title><style>{CSS}</style></head><body><div class="w"><h1>{esc(title)}</h1><p style="margin:0">{esc(summary)}</p>{body}'
            f'<p class="s" style="margin-top:28px">{why} <a href="{html.escape(stop_url)}">Stop the weekly email</a></p><p class="s" style="margin-top:8px">{note} <a href="{site}">Open the site</a></p></div></body></html>')
    text = [title, "", summary]
    for h, n, items in secs:
        text += ["", h.upper()] + ([n] if n else []) + [f"- {html.unescape(t)}\n  {html.unescape(s)}\n  {link(u)}" for t, s, u in items]
    return title, page, "\n".join(text + ["", why, f"Stop the weekly email: {stop_url}", note, site])
