-- New funds join their investor group by themselves. The name patterns that built the groups (20270118, 20270120, 20270123) become rows,
-- and a daily job adds any name not yet decided. It never changes or removes a name already in entity_alias, so a 'rejected' row keeps a name out for good.
-- Undo: select cron.unschedule('join-new-funds'); drop function public.join_new_funds(boolean); drop table public.group_rule; joined names: entity_alias rows whose decided_at falls inside a run of source 'fund_groups' in runs.
-- To take one name out for good: update entity_alias set status = 'rejected' where alias = '...'. A new group needs its own row in group_rule.
create table if not exists public.group_rule (
  id int primary key,                                                   -- within a group the lowest matching id wins
  group_id bigint not null references public.entity_group(id) on delete cascade,
  re text not null, not_re text,                                        -- the name must match re and not not_re
  relation text not null check (relation in ('vehicle_of', 'fund_of', 'part_of', 'split')),  -- split: a fund word in the name = fund_of, else vehicle_of
  only_list text check (only_list in ('NSDL', 'IFSCA')),                -- for common words: only names on this register
  country_in text[], country_out text[],                                -- register country; a name with no country waits
  rule text not null check (char_length(rule) <= 190)
);
alter table public.group_rule enable row level security;                -- no policy: only the job reads it
revoke all on public.group_rule from anon, authenticated;

insert into public.group_rule (id, group_id, re, not_re, relation, only_list, country_in, country_out, rule)
select v.id, g.id, v.re, v.nre, v.rel, v.lst, v.cin, v.cout, v.rule from (values
  (10, 'BlackRock', '^jio ?blackrock', null, 'part_of', null, null::text[], null::text[], 'Joint venture of BlackRock and Jio Financial Services'),
  (12, 'BlackRock', '^blackrock .', null, 'fund_of', null, null, null, 'BlackRock in the name'),
  (13, 'BlackRock', '^ishares .', null, 'fund_of', null, null, null, 'iShares, BlackRock''s index funds'),
  (20, 'Fidelity International', '^fil ', null, 'vehicle_of', 'NSDL', null, null, 'FIL, short for the firm''s legal name'),
  (21, 'Fidelity International', '^fidelity +(funds|active strategy|asian values|common contractual|investment funds|ucits|qualifying investor|korea|emerging markets limited|global investment fund)', null, 'fund_of', null, null, null, 'Fidelity fund registered outside the US and Canada'),
  (22, 'Fidelity International', '^fidelity .', '^fidelity (global fund|international|investments)$', 'fund_of', null, null, array['CANADA', 'UNITED STATES OF AMERICA'], 'Fidelity fund registered outside the US and Canada'),
  (30, 'Fidelity Investments', '^variable insurance products', null, 'fund_of', null, null, null, 'Variable Insurance Products, Fidelity''s funds for insurers'),
  (31, 'Fidelity Investments', '^(fmrc )?fidelity .', '^fidelity (global fund|international|investments)$|^fidelity +(funds|active strategy|asian values|common contractual|investment funds|ucits|qualifying investor|korea|emerging markets limited|global investment fund)', 'fund_of', null, array['CANADA', 'UNITED STATES OF AMERICA'], null, 'Fidelity fund registered in the US or Canada'),
  (40, 'Morgan Stanley', '^morgan stanley (asia|investments \(mauritius|mauritius company|investment management|fund advisor|pe$)', null, 'vehicle_of', null, null, null, 'Morgan Stanley company, by name'),
  (41, 'Morgan Stanley', '^morgan stanley .', null, 'fund_of', null, null, null, 'Morgan Stanley in the name'),
  (42, 'Morgan Stanley', '^(eaton vance|calvert|parametric) .', '^calvert impact capital', 'fund_of', 'NSDL', null, null, 'Eaton Vance, Calvert or Parametric, part of Morgan Stanley since March 2021'),
  (43, 'Morgan Stanley', '^north haven india', null, 'fund_of', null, null, null, 'North Haven India, its infrastructure funds'),
  (50, 'Kedaara', '^kedaara .', null, 'vehicle_of', null, null, null, 'Kedaara in the name'),
  (51, 'Aditya Birla Group', '^absl .', null, 'fund_of', null, null, null, 'ABSL in the name (Aditya Birla Sun Life)'),
  (60, 'OrbiMed', '^orbimed .', null, 'vehicle_of', null, null, null, 'OrbiMed in the name'),
  (61, 'Norwest', '^norwest (venture|capital)', null, 'vehicle_of', null, null, null, 'Norwest in the name'),
  (62, 'Nexus Venture Partners', '^nexus (ventures|opportunity)', null, 'vehicle_of', null, null, null, 'Nexus Ventures in the name'),
  (63, 'Elevation Capital', '^elevation capital (v|viii) ', null, 'vehicle_of', null, null, null, 'Elevation Capital in the name'),
  (64, 'Elevation Capital', '^saif (iii|partners india|advisors)', null, 'vehicle_of', null, null, null, 'SAIF Partners, the firm''s old name'),
  (65, 'Alpha Wave Global', '^alpha wave .', null, 'vehicle_of', null, null, null, 'Alpha Wave in the name'),
  (66, 'Alpha Wave Global', '^falcon edge .', null, 'vehicle_of', null, null, null, 'Falcon Edge, the firm''s old name'),
  (67, 'Ribbit', '\mribbit\M', '^ribbit( capital)?$', 'vehicle_of', null, null, null, 'Ribbit in the name'),
  (68, 'Steadview Capital', '^steadview .', null, 'vehicle_of', null, null, null, 'Steadview in the name'),
  (69, 'Think Investments', '^think investments', null, 'vehicle_of', null, null, null, 'Think Investments in the name'),
  (70, 'Tiger Global', '^tiger global .', null, 'vehicle_of', null, null, null, 'Tiger Global in the name'),
  (71, 'Everstone', '^everstone .', null, 'vehicle_of', null, null, null, 'Everstone in the name'),
  (72, 'Actis', '^actis .', null, 'vehicle_of', null, null, null, 'Actis in the name'),
  (73, 'L Catterton', '^l catterton .', null, 'vehicle_of', null, null, null, 'L Catterton in the name'),
  (74, 'Apax Partners', '^apax x', null, 'vehicle_of', null, null, null, 'Apax in the name'),
  (75, 'British International Investment', '^bii |^british international investment .', null, 'vehicle_of', null, null, null, 'BII, the short name'),
  (76, 'CPP Investments', '^cpp investment board|^cppib .', null, 'vehicle_of', null, null, null, 'CPP Investment Board, the legal name'),
  (77, 'CDPQ', '^cdpq .', null, 'vehicle_of', null, null, null, 'CDPQ in the name'),
  (78, 'CDPQ', '^caisse de depot et placement du quebec .', null, 'vehicle_of', null, null, null, 'CDPQ''s own money, run by the outside manager named'),
  (79, 'Ontario Teachers'' Pension Plan', '^ontario teachers', null, 'vehicle_of', null, null, null, 'Ontario Teachers'' in the name'),
  (80, 'OMERS', '^omers .', null, 'vehicle_of', null, null, null, 'OMERS in the name'),
  (81, 'Fairfax India', '^fih ', null, 'vehicle_of', 'NSDL', array['MAURITIUS'], null, 'FIH, the name of Fairfax India''s Mauritius companies'),
  (82, 'GQG Partners', '^gqg .', null, 'split', null, null, null, 'GQG in the name'),
  (83, 'GQG Partners', '^goldman sachs trust ii .*gqg partners', null, 'fund_of', null, null, null, 'Goldman Sachs fund run by GQG'),
  (84, 'Multiples', '^multiples .', null, 'vehicle_of', 'IFSCA', null, null, 'Multiples in the name, GIFT City list'),
  (85, 'Blume Ventures', '^blume .', null, 'vehicle_of', 'IFSCA', null, null, 'Blume in the name, GIFT City list'),
  (86, 'True North', '^true north .', null, 'vehicle_of', 'IFSCA', null, null, 'True North in the name, GIFT City list'),
  (87, '360 ONE', '^360 one .', null, 'split', null, null, null, '360 ONE in the name'),
  (88, 'Kotak Mahindra', '^kotak .', '^kotak marine|^kotak mahindra bank', 'split', null, null, null, 'Kotak in the name'),
  (89, 'HDFC Group', '^hdfc .', '^hdfc bank', 'split', null, null, null, 'HDFC in the name'),
  (90, 'ICICI Group', '^icici .', '^icici bank', 'split', null, null, null, 'ICICI in the name'),
  (91, 'Motilal Oswal', '^motilal oswal .|^mo alternative', null, 'split', null, null, null, 'Motilal Oswal in the name'),
  (92, 'Nippon India', '^nippon (life )?india .', null, 'split', null, null, null, 'Nippon India in the name'),
  (93, 'Tata Group', '^tata (india|indian|global dynamic) ', null, 'split', null, null, null, 'Tata in the name (Tata Asset Management)'),
  (94, 'Fairfax', '^hwic asia', null, 'vehicle_of', null, null, null, 'HWIC Asia, which runs Indian investments for Fairfax'),
  (110, 'Accel', '^accel (india|growth) .*mauritius', null, 'vehicle_of', null, null, null, 'Accel in the name'),
  (111, 'ADIA', '^abu dhabi investment authority .', null, 'vehicle_of', null, null, null, 'ADIA''s own money: its full name is in the name'),
  (112, 'Bain', '^bc asia investments [xvi]+ ', null, 'vehicle_of', null, null, null, 'BC Asia Investments, Bain Capital''s numbered companies'),
  (113, 'Bessemer Venture Partners', '^bessemer (india|venture partners .)', null, 'vehicle_of', null, null, null, 'Bessemer in the name'),
  (114, 'Blackstone', '^bcp (asia ii|topco) ', null, 'vehicle_of', null, null, null, 'BCP Asia II or BCP Topco, Blackstone Capital Partners'),
  (115, 'General Atlantic', '^general atlantic singapore .', null, 'vehicle_of', null, null, null, 'General Atlantic in the name'),
  (116, 'Investcorp', '^investcorp india .', null, 'vehicle_of', null, null, null, 'Investcorp in the name'),
  (117, 'KKR', '^kkr .', null, 'split', null, null, null, 'KKR in the name'),
  (118, 'LeapFrog', '^leapfrog .*(india|financial inclusion)', null, 'vehicle_of', null, null, null, 'LeapFrog in the name'),
  (119, 'Lightspeed', '^lightspeed (india|venture) partners .', null, 'vehicle_of', null, null, null, 'Lightspeed in the name'),
  (120, 'Peak XV', '^peak xv partners .', null, 'vehicle_of', null, null, null, 'Peak XV in the name'),
  (121, 'Prosus', '^mih (india|investments one)', null, 'vehicle_of', null, null, null, 'MIH, the name of Prosus holding companies'),
  (122, 'SoftBank', '^svf .*\((cayman|de)\)', null, 'vehicle_of', null, null, null, 'SVF, the SoftBank Vision Fund'),
  (123, 'TPG', '^tpg (asia|growth|sg|fett) ', null, 'vehicle_of', null, null, null, 'TPG in the name'),
  (124, 'WestBridge', '^westbridge crossover', null, 'vehicle_of', null, null, null, 'WestBridge in the name')
) v(id, canonical, re, nre, rel, lst, cin, cout, rule) join public.entity_group g on g.kind = 'investor' and g.canonical = v.canonical
on conflict (id) do nothing;

-- Returns the names it adds (dry = true: the names it would add). Sources: the NSDL and GIFT City registers, shareholding filings, NSE bulk and block deals. News is left out: its names are read by a machine.
create or replace function public.join_new_funds(dry boolean default false) returns table (canonical text, alias text, relation text, rule text)
language plpgsql security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare t0 timestamptz := clock_timestamp(); n_new int;
begin
  create temp table _join on commit drop as
  with src as (select name, country, 'NSDL' as list from fpi_registry union all select name, null, 'IFSCA' from ifsca_entities
      union all select holder, null, null from shareholdings union all select investor, null, null from stories_cache where source in ('nse_bulk', 'nse_block') and investor is not null),
  n as (select (array_agg(btrim(name) order by list is null, name))[1] as name, norm_name(name) as k, array_agg(distinct country) filter (where country is not null) as cs, array_agg(distinct list) filter (where list is not null) as lists
      from src where char_length(name) <= 300 group by 2),
  fresh as (select * from n where k <> '' and not exists (select 1 from entity_alias a where a.kind = 'investor' and a.alias_key = n.k) and not exists (select 1 from entity_group g where g.kind = 'investor' and norm_name(g.canonical) = n.k)),
  hit as (select distinct on (f.k, r.group_id) f.k, f.name, r.group_id, r.rule, case when r.relation <> 'split' then r.relation when f.name ~* '\m(funds?|fof|etf|trust|scheme|vcc|feeder|aif|cit)\M' then 'fund_of' else 'vehicle_of' end as relation
      from fresh f join group_rule r on f.name ~* r.re and (r.not_re is null or f.name !~* r.not_re) and (r.only_list is null or r.only_list = any (f.lists))
        and (r.country_in is null or f.cs <@ r.country_in) and (r.country_out is null or not f.cs && r.country_out)
      order by f.k, r.group_id, r.id)
  select h.* from hit h where (select count(*) from hit x where x.k = h.k) = 1;   -- a name that fits two groups is left for a person
  select count(*) into n_new from _join;
  if not dry then
    -- shortcut: more than 60 at once means a pattern or a source went wrong, not new funds; the run fails and shows on the Sources tab.
    if n_new > 60 then
      insert into runs (source, started_at, finished_at, ok, items_found, items_new, error) values ('fund_groups', t0, clock_timestamp(), false, n_new, 0, 'More than 60 new names at once; none added. Check join_new_funds(true).');
      return;
    end if;
    insert into entity_alias (group_id, alias, alias_key, relation, status, rule, kind) select j.group_id, j.name, j.k, j.relation, 'confirmed', j.rule, 'investor' from _join j on conflict (kind, alias_key) do nothing;
    insert into runs (source, started_at, finished_at, ok, items_found, items_new) values ('fund_groups', t0, clock_timestamp(), true, n_new, n_new);
  end if;
  return query select g.canonical, j.name, j.relation, j.rule from _join j join entity_group g on g.id = j.group_id order by 1, 2;
  drop table _join;
end $$;
revoke all on function public.join_new_funds(boolean) from public, anon, authenticated;

-- 23:40 IST, after the day's registers, filings and deals are in.
select cron.schedule('join-new-funds', '10 18 * * *', 'select public.join_new_funds()');
