-- Four profiles held the facts of another company with the same name (read by hand 23 Dec 2026). Cleared; the page then uses the country its stories name.
-- To undo, look the ids up again at Wikidata: Actis Q19952786 (French insulation maker), Bain Q764850 (consulting firm, not Bain Capital), Lightspeed Q18635265 (shop software), Ribbit Q7322233 (closed telecom firm).
update investor_profiles set label = null, description = null, country = null, website = null, wikidata_id = null, inception = null, headquarters = null, summary = null, wikipedia_url = null, parent = null, owner = null,
  site_title = null, site_description = null, site_founded = null, site_address = null, site_links = null
where (holder, wikidata_id) in (('Actis', 'Q19952786'), ('Bain', 'Q764850'), ('Lightspeed', 'Q18635265'), ('Ribbit', 'Q7322233'));
