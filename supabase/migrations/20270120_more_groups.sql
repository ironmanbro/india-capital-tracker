-- More investor groups for the group one-pager. Rows only; no table changes. Undo: delete from entity_group where kind = 'investor' and canonical in (the list below).
-- Relations mean the same as in 20270118. Left out because the owner could not be confirmed or the name only looks alike:
-- Al Mehwar Commercial Investments; Fairfax County (US pension funds); Reliance Trust (US bank); Reliance Power and Infrastructure (a separate group); Tiger Pacific; Advent Global funds; Warburg Value Fund; Adani Wilmar.
with src as (select name from fpi_registry union select name from ifsca_entities union select holder from shareholdings),
g(canonical, note) as (values
  ('OrbiMed', null), ('Norwest', null), ('Nexus Venture Partners', null), ('Elevation Capital', 'Called SAIF Partners until October 2020'), ('Alpha Wave Global', 'Called Falcon Edge Capital until 2021'),
  ('Ribbit', null), ('Steadview Capital', null), ('Think Investments', null), ('Tiger Global', null), ('Everstone', null), ('Actis', null), ('L Catterton', null), ('Apax Partners', null),
  ('British International Investment', null), ('CPP Investments', null), ('CDPQ', null), ('Ontario Teachers'' Pension Plan', null), ('OMERS', null), ('Qatar Investment Authority', null), ('International Holding Company', null),
  ('Fairfax', null), ('Fairfax India', null), ('GQG Partners', null), ('Multiples', null), ('Blume Ventures', null), ('True North', null),
  ('360 ONE', null), ('Kotak Mahindra', null), ('HDFC Group', null), ('ICICI Group', null), ('Motilal Oswal', null), ('Nippon India', null), ('Tata Group', 'Companies as listed at tata.com, read 23 Dec 2026'), ('Adani Group', 'Companies as listed in the Adani Ports 2026 report, read 23 Dec 2026'), ('Reliance Industries', 'Major subsidiaries as listed at ril.com, read 23 Dec 2026')),
-- Names picked by pattern, each result read by hand before saving. split: names with a fund word in them are funds managed for others.
pat(canonical, re, split, rule) as (values
  ('OrbiMed', '^orbimed ', false, 'OrbiMed in the name'), ('Norwest', '^norwest (venture|capital)', false, 'Norwest in the name'), ('Nexus Venture Partners', '^nexus (ventures|opportunity)', false, 'Nexus Ventures in the name'),
  ('Elevation Capital', '^elevation capital (v|viii) ', false, 'Elevation Capital in the name'), ('Elevation Capital', '^saif (iii|partners india|advisors) ?', false, 'SAIF Partners, the firm''s old name'),
  ('Alpha Wave Global', '^alpha wave ', false, 'Alpha Wave in the name'), ('Alpha Wave Global', '^falcon edge ', false, 'Falcon Edge, the firm''s old name'), ('Ribbit', '\mribbit\M', false, 'Ribbit in the name'),
  ('Steadview Capital', '^steadview ', false, 'Steadview in the name'), ('Think Investments', '^think investments', false, 'Think Investments in the name'), ('Tiger Global', '^tiger global ', false, 'Tiger Global in the name'),
  ('Everstone', '^everstone ', false, 'Everstone in the name'), ('Actis', '^actis ', false, 'Actis in the name'), ('L Catterton', '^l catterton ', false, 'L Catterton in the name'), ('Apax Partners', '^apax x', false, 'Apax in the name'),
  ('British International Investment', '^bii |^british international investment', false, 'BII, the short name'), ('CPP Investments', '^cpp investment board|^cppib ', false, 'CPP Investment Board, the legal name'),
  ('CDPQ', '^cdpq ', false, 'CDPQ in the name'), ('CDPQ', '^caisse de depot et placement du quebec .', false, 'CDPQ''s own money, run by the outside manager named'),
  ('Ontario Teachers'' Pension Plan', '^ontario teachers', false, 'Ontario Teachers'' in the name'), ('OMERS', '^omers ', false, 'OMERS in the name'),
  ('Fairfax', '^hwic asia', false, 'Runs Indian investments for Fairfax, care of Hamblin Watsa, its investment arm'), ('Fairfax India', '^fih ', false, 'Mauritius subsidiary named in Fairfax India''s annual filings'),
  ('GQG Partners', '^gqg ', true, 'GQG in the name'), ('GQG Partners', '^goldman sachs trust ii .*gqg partners', true, 'Goldman Sachs fund run by GQG'),
  ('Multiples', '^multiples ', false, 'Multiples in the name, GIFT City list'), ('Blume Ventures', '^blume ', false, 'Blume in the name, GIFT City list'), ('True North', '^true north ', false, 'True North in the name, GIFT City list'),
  ('360 ONE', '^360 one ', true, '360 ONE in the name'), ('Kotak Mahindra', '^kotak (?!mahindra bank|marine)', true, 'Kotak in the name'), ('HDFC Group', '^hdfc (?!bank)', true, 'HDFC in the name'),
  ('ICICI Group', '^icici (?!bank)', true, 'ICICI in the name'), ('Motilal Oswal', '^motilal oswal |^mo alternative', true, 'Motilal Oswal in the name'), ('Nippon India', '^nippon (life )?india ', true, 'Nippon India in the name'),
  ('Tata Group', '^tata (india|indian|global dynamic) ', true, 'Tata in the name (Tata Asset Management)')),
names(canonical, alias, relation, rule) as (
  select canonical, min(name), case when split and min(name) ~* '\m(funds?|fof|etf|trust|scheme|vcc|feeder|aif|cit)\M' then 'fund_of' else 'vehicle_of' end, min(rule) from pat join src on src.name ~* re group by canonical, split, norm_name(name)
  union all select v.c, v.a, v.r, v.w from (values
    ('Elevation Capital', 'SAIF Partners', 'same', 'Its name until October 2020'), ('Elevation Capital', 'ELEVATION CAPITAL SERIES 1, L.P.', 'related', 'Same name; the register does not say who controls it'),
    ('Alpha Wave Global', 'Falcon Edge Capital', 'same', 'Its name until 2021'),
    ('Tiger Global', 'Internet Fund III Pte. Ltd.', 'vehicle_of', 'Named in the press as Tiger Global''s holding company in Razorpay'), ('Tiger Global', 'Internet Fund VI Pte. Ltd.', 'vehicle_of', 'Named as the seller for Tiger Global''s stake in the Groww share sale'),
    ('British International Investment', 'CDC Group', 'same', 'Its name until 2022'), ('CPP Investments', 'CANADA PENSION PLAN INVESTMENT BOARD', 'same', 'Its legal name'), ('CPP Investments', 'CPPIB', 'same', 'Short for its legal name'),
    ('CDPQ', 'CAISSE DE DEPOT ET PLACEMENT DU QUEBEC', 'same', 'Its full name'), ('Ontario Teachers'' Pension Plan', '2452991 ONTARIO LIMITED', 'vehicle_of', 'Wholly owned, per Land Matrix; bought into Mahindra Susten for it'),
    ('Qatar Investment Authority', 'Qatar Holding LLC', 'vehicle_of', 'Its investment company'), ('Qatar Investment Authority', 'QIA', 'same', 'Its short name'),
    ('International Holding Company', 'IHC', 'same', 'Its short name'), ('International Holding Company', 'International Holding Company (IHC)', 'same', 'Its short name'),
    ('International Holding Company', 'Green Energy Investment Holding RSC Limited', 'vehicle_of', 'Named among IHC''s own holdings in 2023 news reports'), ('International Holding Company', 'Green Enterprises Investment Holding RSC Limited', 'vehicle_of', 'Named among IHC''s own holdings in 2023 news reports'),
    ('Fairfax', 'Fairfax Financial Holdings', 'same', 'Its full name'), ('Fairfax', 'HAMBLIN WATSA INVESTMENT COUNSEL LTD.', 'vehicle_of', 'Its investment arm'), ('Fairfax', 'Fairfax India', 'part_of', 'Its listed India company; has its own page'),
    ('Fairfax India', 'Fairfax India Holdings', 'same', 'Its full name'), ('GQG Partners', 'GQG', 'same', 'Its short name'), ('Apax Partners', 'Apax', 'same', 'Its short name'),
    ('360 ONE', '360 ONE WAM', 'same', 'Its listed company'), ('Kotak Mahindra', 'Kotak', 'same', 'Its short name'), ('Kotak Mahindra', 'Kotak Mahindra Bank', 'vehicle_of', 'The listed parent'),
    ('HDFC Group', 'HDFC Bank', 'vehicle_of', 'The listed parent'), ('ICICI Group', 'ICICI Bank', 'vehicle_of', 'The listed parent'),
    ('Nippon India', 'Nippon Life India Asset Management', 'same', 'Its listed company'),
    ('Tata Group', 'Tata Asset Management Private Limited (IFSC Branch)', 'vehicle_of', 'Tata Asset Management is listed at tata.com'), ('Tata Group', 'Tata Enterprises Overseas Limited', 'related', 'Same name; the filing does not say who controls it'),
    ('Reliance Industries', 'Reliance', 'same', 'Its short name'), ('Reliance Industries', 'Jio Fin Services', 'part_of', 'Jio Financial Services, split out of Reliance Industries in 2023')) v(c, a, r, w)
  union all select 'Tata Group', c, 'part_of', 'Listed as a group company at tata.com' from unnest(array['Tata Steel', 'Tata Consultancy Services', 'Tata Motors', 'Tata Power', 'Titan', 'Trent', 'Voltas', 'Indian Hotels', 'Tata Chemicals', 'Tata Communications', 'Tata Technologies', 'Tata Capital', 'Tata Consumer Products', 'Tata Elxsi', 'Tata Play', 'Air India']) c
  union all select 'Adani Group', c, 'part_of', 'Listed in the group''s company list, Adani Ports 2026 report' from unnest(array['Adani Enterprises', 'Adani Ports and Special Economic Zone', 'Adani Green Energy', 'Adani Energy Solutions', 'Adani Power', 'Adani Total Gas', 'Adani Airport Holdings', 'Ambuja Cements', 'ACC', 'NDTV']) c
  union all select 'Reliance Industries', c, 'part_of', 'Listed as a major subsidiary or associate at ril.com' from unnest(array['Jio Platforms', 'Reliance Jio Infocomm', 'Reliance Retail Ventures', 'Reliance Retail', 'Alok Industries', 'Just Dial']) c),
made as (insert into entity_group (canonical, kind, note) select canonical, 'investor', note from g on conflict (kind, canonical) do nothing returning id, canonical)
insert into entity_alias (group_id, alias, alias_key, relation, status, rule, kind)
select distinct on (norm_name(n.alias)) made.id, n.alias, norm_name(n.alias), n.relation, 'confirmed', n.rule, 'investor' from names n join made using (canonical) where norm_name(n.alias) <> '' order by norm_name(n.alias), n.relation = 'same' desc
on conflict (kind, alias_key) do nothing;
