"""Offline checks for the GLEIF match rules (no network): a name match alone is never enough."""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(__file__))
import gleif_enrich as g

MONACO_BLACKROCK = {"lei": "89450092Q7JCNRQXYW05", "legalName": "BLACKROCK", "jurisdiction": "MC", "legalAddress": {"country": "MC"}, "headquarters": {"country": "MC"}}
US_BLACKROCK = {"lei": "529900VBK42Y5HHRMD23", "legalName": "BlackRock, Inc.", "jurisdiction": "US-DE", "legalAddress": {"country": "US"}, "headquarters": {"country": "US"}}


class Rules(unittest.TestCase):
    def test_country_names_as_the_database_writes_them(self):
        for s in ("United States", "UNITED STATES OF AMERICA", "USA", "us"):
            self.assertEqual(g.country_iso(s), "US")
        self.assertEqual(g.country_iso("Korea, Republic of"), "KR")
        self.assertEqual(g.country_iso("UAE"), "AE")
        self.assertIsNone(g.country_iso("Atlantis"))
        self.assertIsNone(g.country_iso(""))

    def test_record_countries_reads_jurisdiction_and_addresses(self):
        self.assertEqual(g.record_countries(US_BLACKROCK), {"US"})
        self.assertEqual(g.record_countries({"jurisdiction": "KY", "legalAddress": {"country": "KY"}, "headquarters": {"country": "SG"}}), {"KY", "SG"})

    def test_same_name_in_another_country_is_refused(self):
        ok, why = g.corroborated(MONACO_BLACKROCK, "United States", "Blackrock")
        self.assertFalse(ok, why)
        self.assertTrue(g.corroborated(US_BLACKROCK, "United States", "Blackrock")[0])

    def test_a_bare_brand_with_no_known_country_is_refused(self):
        self.assertFalse(g.corroborated(MONACO_BLACKROCK, None, "KKR")[0])
        self.assertFalse(g.corroborated(MONACO_BLACKROCK, "Atlantis", "Blackrock")[0])      # a country we cannot read counts as unknown

    def test_a_legal_form_word_is_enough_when_no_country_is_known(self):
        self.assertTrue(g.corroborated(US_BLACKROCK, None, "BlackRock, Inc.")[0])
        self.assertTrue(g.corroborated(US_BLACKROCK, None, "Tpg Fett Holdings Pte. Ltd.")[0])

    def test_offline_revalidation_drops_brands_and_keeps_legal_names(self):
        cache = {"blackrock": {**MONACO_BLACKROCK, "input": "BlackRock", "checked_on": "2026-11-30"}, "tpg fett holdings": {**US_BLACKROCK, "input": "Tpg Fett Holdings Pte. Ltd.", "checked_on": "2026-11-30"}}
        dropped = g.revalidate(cache, {}, offline=True)
        self.assertEqual([d[0] for d in dropped], ["BlackRock"])
        self.assertIsNone(cache["blackrock"]["lei"])
        self.assertFalse(g.fresh(cache["blackrock"]))                                          # looked up again once the hints exist
        self.assertTrue(cache["tpg fett holdings"]["lei"])


if __name__ == "__main__":
    unittest.main()
