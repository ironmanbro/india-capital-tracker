-- Two investor groups for the group one-pager. Rows only; no table changes. Undo: delete from entity_group where canonical in (...) (aliases go with it).
-- same = another name of the group; vehicle_of = its own fund, holding or arm (deals and stakes count in the group's totals);
-- fund_of = a fund it manages for others and part_of = a group company (both listed, never added to the totals); related = named together, control not stated.
with g as (insert into entity_group (canonical, kind, note) values
    ('Kedaara', 'investor', 'Private equity firm, Mumbai (kedaara.com)'),
    ('Aditya Birla Group', 'investor', 'Companies as listed at adityabirla.com/businesses/companies, read 23 Dec 2026')
  on conflict (kind, canonical) do nothing returning id, canonical),
reg as (select name from fpi_registry union select name from ifsca_entities),
names(canonical, alias, relation, rule) as (
  select 'Kedaara', 'Kedaara Capital', 'same', 'Full name of the firm'
  union all select 'Kedaara', min(name), 'vehicle_of', 'Kedaara in the name; IFSCA list gives the same Signature Building, 9th floor, GIFT City office'
    from reg where name ~* '^kedaara ' group by norm_name(name)
  union all select 'Aditya Birla Group', v.a, v.r, v.w from (values
    ('ABSL', 'same', 'Aditya Birla Sun Life, the short name its funds use'),
    ('Aditya Birla Sun Life AMC', 'vehicle_of', 'Listed as a group company at adityabirla.com'),
    ('Aditya Birla Sun Life AMC International (IFSC) Limited', 'vehicle_of', 'GIFT City arm of Aditya Birla Sun Life AMC'),
    ('Aditya Birla Sun Life AMC Limited (IFSC Branch)', 'vehicle_of', 'GIFT City branch of Aditya Birla Sun Life AMC'),
    ('ADITYA BIRLA SUN LIFE ASSET MANAGEMENT COMPANY PTE. LTD', 'vehicle_of', 'Singapore arm of Aditya Birla Sun Life AMC'),
    ('SUN LIFE ADITYA BIRLA INDIA FUND', 'related', 'Canadian fund carrying both names; the register does not say who controls it'),
    ('Aditya Birla Housing Finance', 'part_of', 'Reported as a unit of Aditya Birla Capital; not on the group website list')) v(a, r, w)
  union all select 'Aditya Birla Group', min(name), 'fund_of', 'ABSL in the name (Aditya Birla Sun Life)' from reg where name ~* '^absl ' group by norm_name(name)
  union all select 'Aditya Birla Group', c, 'part_of', 'Listed as a group company at adityabirla.com' from unnest(array['UltraTech Cement', 'Grasim Industries', 'Hindalco Industries', 'Novelis',
    'Aditya Birla Capital', 'Aditya Birla Fashion and Retail', 'Aditya Birla Fashion & Retail', 'Aditya Birla Lifestyle Brands', 'Aditya Birla Real Estate', 'Aditya Birla Renewables', 'Aditya Birla Health Insurance', 'Vodafone Idea']) c)
insert into entity_alias (group_id, alias, alias_key, relation, status, rule, kind)
select g.id, n.alias, norm_name(n.alias), n.relation, 'confirmed', n.rule, 'investor' from names n join g using (canonical) where norm_name(n.alias) <> ''
on conflict (kind, alias_key) do nothing;
