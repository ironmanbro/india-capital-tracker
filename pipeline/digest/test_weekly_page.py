"""python3 pipeline/digest/test_weekly_page.py"""
import os, tempfile
from datetime import date, datetime
import weekly_page as p
wk = lambda cr, a, b: {"cr": cr, "usd": cr / 9, "n": 5, "first": a, "last": b}
d = {"mon": date(2026, 12, 14), "this": wk(-900, date(2026, 12, 14), date(2026, 12, 18)), "prev": wk(450, date(2026, 12, 7), date(2026, 12, 11)), "sectors": [], "alerts": {}, "ahead": [],
     "deals": [("$5 million", {"title": 'A <script>x</script> "B"', "deal_stage": "agreed", "source_name": "S&P", "published_at": "2026-12-15T00:00:00+00:00", "url": "javascript:alert(1)"})],
     "rules": [{"title": "Rule </script>", "regulator": "SEBI", "issued_on": "2026-12-16", "url": "https://example.test/a"}]}
name, page = p.article(d, datetime(2026, 12, 19, 10, tzinfo=p.IST))
assert name == "2026-12-14.html" and "sold a net ₹900 cr" in page and "after buying a net ₹450 cr" in page
assert page.count("<script") == 1 and "javascript:" not in page and "&lt;script&gt;" in page
assert f'rel="canonical" href="{p.SITE}/weekly/2026-12-14"' in page
with tempfile.TemporaryDirectory() as t:
    with open(os.path.join(t, name), "w", encoding="utf-8") as f: f.write(page)
    assert '<a href="/weekly/2026-12-14">Week of 14 Dec 2026</a>' in p.index(t)
print("weekly page test passed")
