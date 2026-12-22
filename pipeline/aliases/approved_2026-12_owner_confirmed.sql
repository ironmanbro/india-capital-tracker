-- NOT YET RUN. Section B of docs/name-links-for-review.md. Run only after the owner confirms each name; delete any that are wrong.
with v(canonical, alias, relation, rule) as (values
  ('Blackstone', 'BRE ASIA ICC HOLDINGS LTD', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('Brookfield', 'PROJECT BALLET BANGALORE HOLDINGS (DIFC) PVT LTD', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('Brookfield', 'PROJECT BALLET CHENNAI HOLDINGS (DIFC) PVT LTD', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('Brookfield', 'PROJECT BALLET HMA HOLDINGS (DIFC) PVT LTD', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('Brookfield', 'PROJECT BALLET UDAIPUR HOLDINGS (DIFC) PVT LTD', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('Fairfax India', 'FIH Mauritius Investments Ltd', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('GIC', 'CHISWICK INVESTMENT PTE LTD', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('GIC', 'GAMNAT PTE. LTD.', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('GIC', 'GOVERNMENT OF SINGAPORE', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('GIC', 'GOVERNMENT OF SINGAPORE - E', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('Nexus Venture Partners', 'NEXUS OPPORTUNITY FUND II LTD', 'vehicle_of', 'Same name pattern as Nexus Venture Partners'' funds: please confirm'),
  ('Nexus Venture Partners', 'NEXUS VENTURES III LIMITED', 'vehicle_of', 'Same name pattern as Nexus Venture Partners'' funds: please confirm'),
  ('Nexus Venture Partners', 'NEXUS VENTURES IV, LTD.', 'vehicle_of', 'Same name pattern as Nexus Venture Partners'' funds: please confirm'),
  ('Nexus Venture Partners', 'NEXUS VENTURES VI HOLDINGS, LLC', 'vehicle_of', 'Same name pattern as Nexus Venture Partners'' funds: please confirm'),
  ('Prosus', 'NASPERS VENTURES BV', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('Temasek', 'DUNEARN INVESTMENTS (MAURITIUS) PTE LTD', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('Tiger Global', 'Internet Fund Iii Pte. Ltd.', 'vehicle_of', 'General knowledge, no source found: please confirm'),
  ('Tiger Global', 'Internet Fund VI Pte. Ltd.', 'vehicle_of', 'General knowledge, no source found: please confirm')
), g as (
  insert into public.entity_group (canonical, kind) select distinct canonical, 'investor' from v on conflict (kind, canonical) do nothing returning id, canonical
), ag as (select id, canonical from g union select id, canonical from public.entity_group where kind = 'investor')
insert into public.entity_alias (group_id, kind, alias, alias_key, relation, rule)
select ag.id, 'investor', v.alias, k.key, v.relation, v.rule
from (select distinct on (public.norm_name(alias)) * from v order by public.norm_name(alias), alias) v
join ag using (canonical) cross join lateral (select public.norm_name(v.alias) as key) k
where k.key <> ''
on conflict (kind, alias_key) do nothing;
