#!/usr/bin/env python3
"""The public weekly page: the figures of the weekly email (weekly.py) as /weekly/<Monday> and the list /weekly.
Reads only public tables with the public key. When the week is not complete yet, it writes nothing.
Usage: python3 pipeline/digest/weekly_page.py   (.github/workflows/weekly_page.yml runs it each Saturday)"""
import glob, html, json, os, re, sys
from datetime import datetime, timedelta
from send_digest import IST, SITE, fmt_cr, fmt_usd, get
import weekly as w

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "site")
esc = lambda s: html.escape(html.unescape(str(s)))
NAME = "Foreign money in India"
NAV = ('<nav><a class="brand" href="/"><span class="mark" aria-hidden="true">ICT</span>Capital Tracker</a><a href="/weekly">Weekly</a><a href="/investors">Investors</a>'
       '<a href="/companies">Companies</a><a href="/countries">Countries</a><a href="/sectors">Sectors</a><a href="/rules">Rulebook</a></nav>')

def shell(path, title, desc, body, ld=None):
    url = SITE + path
    data = f'<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False).replace("<", chr(92) + "u003c")}</script>' if ld else ""
    return (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n<title>{esc(title)} · Indian Capital Tracker</title>'
            f'<meta name="description" content="{esc(desc)}"><link rel="canonical" href="{url}"><link rel="icon" href="/favicon.svg">\n'
            f'<meta property="og:type" content="{"article" if ld else "website"}"><meta property="og:site_name" content="Indian Capital Tracker"><meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(desc)}">'
            f'<meta property="og:url" content="{url}"><meta property="og:image" content="{SITE}/og.png"><meta name="twitter:card" content="summary_large_image">\n{data}<link rel="stylesheet" href="/static.css"></head><body><main>\n{NAV}\n{body}\n</main></body></html>\n')

def article(d, now):
    """(file name, page) for one week. All stored text is escaped; only http(s) links are kept."""
    summary, secs = w.sections(d, fmt_cr, fmt_usd, SITE)
    path, week = f"/weekly/{d['mon']}", f"{w.dmy(d['mon'])} to {w.dmy(d['mon'] + timedelta(6))}"
    title = f"{NAME}: week of {w.dmy(d['mon'])}"
    link = lambda u: html.escape(u.strip()) if re.match(r"https?://", (u or "").strip(), re.I) else SITE
    body = "".join(f"<h2>{esc(h)}</h2>" + (f'<p class="m">{esc(n)}</p>' if n else "") + "<ul>" + "".join(
        f'<li><a href="{link(u)}">{esc(t)}</a><br><span class="m">{esc(s)}</span></li>' for t, s, u in items) + "</ul>" for h, n, items in secs)
    ld = {"@context": "https://schema.org", "@type": "Article", "headline": title, "description": summary, "datePublished": now.isoformat(timespec="seconds"), "mainEntityOfPage": SITE + path,
          "image": f"{SITE}/og.png", "author": {"@type": "Organization", "name": "Indian Capital Tracker", "url": SITE}, "publisher": {"@type": "Organization", "name": "Indian Capital Tracker", "url": SITE}}
    return f"{d['mon']}.html", shell(path, title, summary, (f'<h1>{esc(title)}</h1><p class="m">{week}. Built {w.dmy(now.date())} from public sources.</p><p>{esc(summary)}</p>{body}'
        f'<h2>Use these figures</h2><p>If you quote them, please link to this page and name the original source. Cite as: Indian Capital Tracker, “{esc(title)}”, {SITE}{path}</p>'
        '<p class="m">Built automatically. Not investment advice. Check the original source before relying on any item. <a href="/about">How the figures are made</a></p>'), ld)

def index(folder):
    items = []
    for f in sorted(glob.glob(os.path.join(folder, "????-??-??.html")), reverse=True):
        with open(f, encoding="utf-8") as h: desc = re.search(r'<meta name="description" content="([^"]*)"', h.read())[1]   # already escaped
        m = os.path.basename(f)[:-5]; items.append(f'<li><a href="/weekly/{m}">Week of {w.dmy(w.day(m))}</a><br><span class="m">{desc}</span></li>')
    desc = "What foreign funds bought and sold in India each week, with the largest deals and rule changes. Sources linked."
    return shell("/weekly", f"{NAME}, week by week", desc, f'<h1>{NAME}, week by week</h1><p class="m">{desc}</p><ul>{"".join(items)}</ul>')

def main():
    now = datetime.now(IST)
    try: d = w.collect(get, now)
    except w.Stop as e: print(f"no page this time: {e}"); return
    folder = os.path.join(ROOT, "weekly"); os.makedirs(folder, exist_ok=True)
    name, page = article(d, now)
    if os.path.exists(os.path.join(folder, name)): print(f"{name} is already published"); return   # a published week is never rewritten
    with open(os.path.join(folder, name), "w", encoding="utf-8", newline="\n") as f: f.write(page)
    with open(os.path.join(ROOT, "weekly.html"), "w", encoding="utf-8", newline="\n") as f: f.write(index(folder))
    print("wrote", name)

if __name__ == "__main__": main()
