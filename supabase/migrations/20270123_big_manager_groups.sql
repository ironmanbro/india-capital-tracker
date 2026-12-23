-- BlackRock, Fidelity and Morgan Stanley groups. Fidelity is two separate firms, so it gets two groups: Fidelity Investments (US, with Canada) and
-- Fidelity International (independent since 1980). Their funds are told apart by the country on the NSDL register.
-- RUN ONLY AFTER the page that reads more than 1,000 names is live (loadAliases uses apiAll); the older page would drop groups.
-- Undo: delete from entity_group where kind = 'investor' and canonical in ('BlackRock', 'Fidelity Investments', 'Fidelity International', 'Morgan Stanley').
-- Left out: other owners' money run by these firms (pension funds, insurers); "Fidelity Global Fund" (one name, funds in Canada and Japan);
-- Calvert Impact Capital (a separate non-profit); Eight Roads and Global Infrastructure Partners (they have their own pages).
with src as (select name, country from fpi_registry union all select name, null from ifsca_entities union all select holder, null from shareholdings union all select investor, null from stories_cache where investor is not null),
n as (select (array_agg(name order by country is null, name))[1] as name, norm_name(name) k, array_agg(distinct country) filter (where country is not null) cs from src
  where name ~* '^(blackrock|ishares|jio ?blackrock|fidelity|fmrc fidelity|fil |variable insurance products|morgan stanley|eaton vance|calvert|parametric|north haven)' group by 2),
c as (select name, k, string_to_array(case
  when name ~* '^jio ?blackrock' then 'BlackRock|part_of|Joint venture of BlackRock and Jio Financial Services'
  when k = '' or name ~* '^(blackrock|ishares|fidelity|fidelity international|fidelity investments|morgan stanley|fidelity global fund)$' or name ~* '^calvert impact capital' then null
  when name ~* '^blackrock (\(singapore\) limited|asset management north asia|life limited)' then 'BlackRock|vehicle_of|BlackRock company, by name'
  when name ~* '^blackrock ' then 'BlackRock|fund_of|BlackRock in the name'
  when name ~* '^ishares ' then 'BlackRock|fund_of|iShares, BlackRock''s index funds'
  when name ~* '^fil ' then 'Fidelity International|vehicle_of|FIL, short for the firm''s legal name'
  when name ~* '^fidelity +(funds|active strategy|asian values|common contractual|investment funds|ucits|qualifying investor|korea|emerging markets limited|global investment fund)'
    or (name ~* '^fidelity' and not cs && array['CANADA', 'UNITED STATES OF AMERICA']) then 'Fidelity International|fund_of|Fidelity fund registered outside the US and Canada'
  when name ~* '^variable insurance' then 'Fidelity Investments|fund_of|Variable Insurance Products, Fidelity''s funds for insurers'
  when name ~* '^(fmrc )?fidelity' then 'Fidelity Investments|fund_of|Fidelity fund registered in the US or Canada'
  when name ~* '^morgan stanley (asia|investments \(mauritius|mauritius company|investment management|fund advisor|pe$)' then 'Morgan Stanley|vehicle_of|Morgan Stanley company, by name'
  when name ~* '^morgan stanley ' then 'Morgan Stanley|fund_of|Morgan Stanley in the name'
  when name ~* '^(eaton vance|calvert|parametric) ' then 'Morgan Stanley|fund_of|Eaton Vance, Calvert or Parametric, part of Morgan Stanley since March 2021'
  when name ~* '^north haven india' then 'Morgan Stanley|fund_of|North Haven India, its infrastructure funds' end, '|') t from n),
names(canonical, alias, k, relation, rule) as (
  select t[1], name, k, t[2], t[3] from c where t is not null
  union all select v.c, v.a, norm_name(v.a), 'same', v.w from (values ('BlackRock', 'BlackRock Inc', 'Its legal name'), ('Fidelity Investments', 'FMR LLC', 'Its legal name'), ('Fidelity Investments', 'Fidelity Management & Research', 'Its fund manager'),
    ('Fidelity International', 'FIL Limited', 'Its legal name'), ('Fidelity International', 'Fidelity International Ltd', 'Its full name')) v(c, a, w)),
made as (insert into entity_group (canonical, kind, note) values ('BlackRock', 'investor', null), ('Fidelity Investments', 'investor', 'Separate from Fidelity International since 1980'), ('Fidelity International', 'investor', 'Separate from Fidelity Investments since 1980'), ('Morgan Stanley', 'investor', null)
  on conflict (kind, canonical) do nothing returning id, canonical)
insert into entity_alias (group_id, alias, alias_key, relation, status, rule, kind)
select distinct on (n.k) made.id, n.alias, n.k, n.relation, 'confirmed', n.rule, 'investor' from names n join made using (canonical) where n.k <> '' order by n.k, n.relation = 'same' desc
on conflict (kind, alias_key) do nothing;

-- "Fidelity" alone can be either firm, so the page no longer says it is the UK one.
update investor_profiles set label = null, description = null, country = null, website = null, wikidata_id = null, inception = null, headquarters = null, summary = null, wikipedia_url = null, parent = null, owner = null,
  site_title = null, site_description = null, site_founded = null, site_address = null, site_links = null where holder = 'Fidelity' and wikidata_id = 'Q5446786';

-- Vanguard is BlackRock's largest shareholder, not its owner or parent.
update investor_profiles set owner = null, parent = null where holder = 'BlackRock' and wikidata_id = 'Q219635';
