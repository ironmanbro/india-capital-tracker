import os, sys, unittest
from unittest import mock
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import peer_flows as P


class T(unittest.TestCase):
    def test_korea_windows_cover_every_month_once(self):
        asked = []
        def fake(url):
            a, b = url.split("/M/")[1].split("/")[:2]
            y, m, got = int(a[:4]), int(a[4:]), []
            while f"{y}{m:02d}" <= b: got.append(f"{y}{m:02d}"); y, m = y + m // 12, m % 12 + 1
            asked.extend(got); assert len(got) <= 10
            return {"StatisticSearch": {"row": [{"TIME": t, "DATA_VALUE": "-1.5", "UNIT_NAME": "Mil.U$ ", "ITEM_NAME1": "Equity securities of P.I., Liabilities "} for t in got]}}
        with mock.patch.object(P, "get", fake), mock.patch.object(P.time, "sleep"):
            for s in range(1, 13):
                asked.clear(); d = P.korea((2024, s), (2026, 11), "sample")
                self.assertEqual(len(asked), len(set(asked))); self.assertEqual(len(d), 35 - s + 1)
                self.assertEqual(P.rows(P.KOR, d, (2024, s))[-1]["period_end"], "2026-11-30")

    def test_gap_is_refused(self):
        d = {f"2025-{m:02d}": 1.0 for m in range(1, 13)}; d["2026-02"] = 1.0
        with self.assertRaises(SystemExit): P.rows(P.BRA, d, (2025, 1))


if __name__ == "__main__": unittest.main()
