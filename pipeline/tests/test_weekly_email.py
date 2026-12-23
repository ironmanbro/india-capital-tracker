"""The weekly email on fixed sample data: totals, what counts as a deal, stale data, escaping, and who it is sent to. No network."""
import io, os, sys, unittest
from contextlib import redirect_stdout
from datetime import datetime, timezone, timedelta
from unittest import mock
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "digest"))
import send_digest as sd, weekly as w

IST = timezone(timedelta(hours=5, minutes=30)); SAT = datetime(2026, 12, 19, 10, tzinfo=IST)
flow = lambda day, cr: {"day": day, "net_cr": cr, "net_usd_m": cr * 10 / 90}
def deal(title, usd, text=None, stage="completed", inv="Fund A", tgt="Alpha Ltd", **kw):
    return {"title": title, "url": "https://e.com/d", "published_at": "2026-12-17T20:00:00+00:00", "source_name": "Mint", "investor": inv, "target": tgt,
            "amount_usd_m": usd, "amount_text": text, "deal_stage": stage, "flow_kind": "capital", "event_type": "entry", **kw}
rule = lambda title, **kw: {"title": title, "url": "https://sebi.gov.in/x", "regulator": "SEBI", "issued_on": "2026-12-15", "doc_type": "circular", "instruments": ["FPI"], **kw}
sector = lambda name, cr: {"as_of": "2026-12-15", "sector": name, "net_equity_inr_cr": cr, "net_equity_usd_mn": round(cr / 9), "source_url": "https://nsdl/x"}

def tables(**over):
    return {"fpi_flows": [flow("2026-12-07", 100), flow("2026-12-08", -400), flow("2026-12-09", 50)] + [flow(f"2026-12-{d}", 1000) for d in range(14, 19)],
        "newest": [{"published_at": "2026-12-19T03:00:00+00:00"}],
        "deals": [deal("Fund A buys Alpha for ₹900 crore", 100, "₹900 crore"), deal("Plan B", 5000, "$5 billion", "plan", tgt="Beta"), deal("Gamma valued at $490 Mn", 80, "$490 Mn", tgt="Gamma"),
            deal("Fund C eyes Delta for $70 million", 70, "$70 million", "agreed", tgt="Delta"), deal("Fund A block deal in Alpha", 50, "₹450 cr", tgt="ALPHA LIMITED"),
            deal('L&#038;T <img src=x onerror=1> unit gets up to $60 million', 60, tgt="Unit", url="javascript:alert(1)"), deal("Foreign investors put in $900 million", 900, "$900 million", inv="Foreign investors")],
        "rules": [rule("New rule"), rule("New rule"), rule("A paper", doc_type="consultation paper"), rule("GIFT rule", regulator="IFSCA")],
        "fpi_sector_latest": [sector("Banks", 500), sector("IT", 20), sector("Power", -300)],
        "fpi_sector_alerts": [{"kind": "streak", "as_of": "2026-12-15", "sector": "Banks", "direction": "buying", "streak_fortnights": 3}],
        "index_events": [{"day": "2027-02-09", "provider": "MSCI", "event": "Review results.", "url": "https://e.com/m", "source": "Mint"}], "weekly_email": [], **over}

def reader(t, seen=None):
    def get(path, key=None):
        if seen is not None: seen.append(path)
        name = path.split("?")[0]
        if name == "stories": name = "newest" if "select=published_at" in path else "rules" if "=eq.regulation" in path else "deals"
        return t[name]
    return get
build = lambda now=SAT, **over: w.render(w.collect(reader(tables(**over)), now), "https://s/unsubscribe?t=1", sd.fmt_cr, sd.fmt_usd, "https://s")

class T(unittest.TestCase):
    def test_figures(self):
        _, page, text = build()
        self.assertIn("This week: +₹5,000 cr (+USD 556 million)\n  14 Dec to 18 Dec 2026, 5 reporting days", text)
        self.assertIn("bought a net ₹5,000 cr (USD 556 million) of Indian securities in the week, after selling a net ₹250 cr", text)
        self.assertIn("Banks: +₹500 cr (+USD 56 million)\n  1 to 15 Dec 2026, 3 fortnights of buying in a row", text)
        self.assertIn("Expected 9 Feb 2027", text)
        self.assertIn("₹900 crore · Completed · Mint, 18 Dec 2026", text)   # 20:00 UTC is the next day in India

    def test_only_real_deals_and_rules(self):
        text = build()[2]
        for no in ("Plan B", "Gamma", "Delta", "block deal", "Foreign investors put", "A paper", "GIFT rule"): self.assertNotIn(no, text)
        self.assertEqual(text.count("New rule"), 1)
        self.assertIsNotNone(w.reported(deal("GIP to invest $162.7 million", 162.7, "₹2,100 Crore"), 90))
        self.assertEqual(w.reported(deal("x", 122.9, "up to Rs 1,081 Cr"), 90)[0], "up to Rs 1,081 Cr")

    def test_escaping_and_links(self):
        page = build()[1]
        self.assertIn("L&amp;T &lt;img src=x onerror=1&gt;", page); self.assertNotIn("<img", page); self.assertNotIn("javascript:", page); self.assertNotIn("&amp;#038;", page)
        self.assertIn("https://s/unsubscribe?t=1", page); self.assertIn("prefers-color-scheme:dark", page)

    def test_empty_sections_left_out(self):
        text = build(deals=[], rules=[], index_events=[], fpi_sector_latest=[])[2]
        for no in ("TOP DEALS", "RULE", "DATES", "SECTORS"): self.assertNotIn(no, text)

    def test_stale_data_stops(self):
        week = lambda *days: [flow(d, 1) for d in ("2026-12-07", "2026-12-08", "2026-12-09", *days)]
        for over in ({"fpi_flows": week("2026-12-14", "2026-12-15", "2026-12-16")}, {"fpi_flows": []}, {"fpi_flows": week("2026-12-17")}, {"newest": [{"published_at": "2026-12-15T00:00:00+00:00"}]},
                     {"fpi_sector_latest": [{**sector("Banks", 1), "as_of": "2026-11-15"}]}):
            with self.assertRaises(w.Stop): build(**over)
        with self.assertRaises(w.Stop): build(now=SAT + timedelta(7))

    def run_main(self, args, env, people=()):
        seen, out, sent = [], io.StringIO(), mock.Mock(return_value=200)
        clock = mock.Mock(wraps=datetime); clock.now.return_value = SAT
        with mock.patch.object(sd, "get", reader(tables(weekly_email=list(people)), seen)), mock.patch.object(sd, "send", sent), mock.patch.object(sd, "opted_in", side_effect=AssertionError("the daily list was read")), \
             mock.patch.object(sd, "datetime", clock), mock.patch.dict(os.environ, env, clear=True), mock.patch.object(sys, "argv", ["x", "--weekly", *args]), mock.patch("builtins.open", mock.mock_open()), redirect_stdout(out):
            try: sd.main(); code = 0
            except SystemExit as e: code = e.code
        return sent, seen, out.getvalue(), code
    KEYS = {"RESEND_API_KEY": "k", "SUPABASE_SERVICE_KEY": "s", "DIGEST_FROM": "a <b@c.d>"}

    def test_dry_run_even_with_every_key(self):
        sent, seen, _, _ = self.run_main([], self.KEYS)
        sent.assert_not_called(); self.assertFalse([p for p in seen if p.startswith("weekly_email")])

    def test_send_only_to_the_weekly_list(self):
        people = [{"email": "one@example.com", "token": "t-1"}, {"email": "two@example.com", "token": "t-2"}]
        sent, _, log, code = self.run_main(["--send"], self.KEYS, people)
        self.assertEqual((code, [c.args[2] for c in sent.call_args_list]), (0, ["one@example.com", "two@example.com"]))
        first = sent.call_args_list[0].args
        self.assertIn("t=t-1", first[4]); self.assertNotIn("t-2", first[4]); self.assertIn("/unsubscribe?t=t-1", first[6]["List-Unsubscribe"]); self.assertEqual(first[7], "weekly-2026-12-14-t-1")
        self.assertNotIn("example.com", log)

    def test_refuses_without_keys_or_over_the_free_limit(self):
        for env, n in (({}, 1), (self.KEYS, 101)):
            sent, _, _, code = self.run_main(["--send"], env, [{"email": "a@example.com", "token": "t"}] * n)
            sent.assert_not_called(); self.assertTrue(code)

if __name__ == "__main__": unittest.main()
