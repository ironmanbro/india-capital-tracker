"""Offline checks for the NSDL sector history logic (no network): which fortnights are asked for, and that gaps are skipped."""
import datetime as dt, os, sys, unittest
sys.path.insert(0, os.path.dirname(__file__))
import sector


class Stamps(unittest.TestCase):
    def test_newest_first_and_never_after_today(self):
        s = sector.fortnight_stamps(6, dt.date(2026, 11, 29))
        self.assertEqual([x[1] for x in s], ["Nov152026", "Oct312026", "Oct152026", "Sep302026", "Sep152026", "Aug312026"])
        self.assertTrue(all(d <= dt.date(2026, 11, 29) for d, _ in s))

    def test_month_end_days_and_year_rollover(self):
        s = [x[1] for x in sector.fortnight_stamps(5, dt.date(2026, 1, 20))]
        self.assertEqual(s, ["Jan152026", "Dec312025", "Dec152025", "Nov302025", "Nov152025"])
        self.assertIn("Feb282026", [x[1] for x in sector.fortnight_stamps(4, dt.date(2026, 3, 10))])        # not a leap year

    def test_a_missing_fortnight_is_skipped_not_fatal(self):
        def fake(stamp):
            if stamp == "Oct312026":
                raise OSError("not published")
            return [{"Sectors": "Banks", "Equity": "1"}]
        got = sector.fetch_history(4, fetch=fake) if False else None
        import datetime
        orig = sector.fortnight_stamps
        sector.fortnight_stamps = lambda n, today=None: orig(n, datetime.date(2026, 11, 29))
        try:
            got = sector.fetch_history(4, fetch=fake)
        finally:
            sector.fortnight_stamps = orig
        self.assertEqual([h["stamp"] for h in got], ["Nov152026", "Oct152026", "Sep302026"])

    def test_june_and_july_are_found_under_either_spelling(self):
        published = {"July312026", "Jul152026", "June302026"}
        def fake(stamp):
            if stamp not in published:
                raise ValueError("No tables found")
            return [{"Sectors": "Banks"}]
        orig = sector.fortnight_stamps
        sector.fortnight_stamps = lambda n, today=None: orig(n, dt.date(2026, 7, 31))
        try:
            got = sector.fetch_history(3, fetch=fake)
        finally:
            sector.fortnight_stamps = orig
        self.assertEqual([(h["stamp"], h["as_of"]) for h in got],
                         [("July312026", "2026-07-31"), ("Jul152026", "2026-07-15"), ("June302026", "2026-06-30")])


if __name__ == "__main__":
    unittest.main()
