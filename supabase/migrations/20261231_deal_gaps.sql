-- Fill empty investor countries and amounts on entry/exit stories of the last 12 months. Applied to the live project on 23 December 2026.
-- investor_country is the investor's HOME country (its owner or manager), as in REVIEW_PROMPT.md and classify.ts. The country a fund is registered in
-- stays in origin_jurisdiction. Only empty values are filled; old values and the evidence for each row are in private.deal_gap_fill.
-- Undo: update public.events e set investor_country = f.old_country, amount_usd_m = f.old_usd_m, amount_text = f.old_text from private.deal_gap_fill f where f.event_id = e.id;

create table if not exists private.deal_gap_fill (
  event_id bigint primary key references public.events(id) on delete cascade,
  old_country text, new_country text, country_basis text, country_evidence text,
  old_usd_m numeric, new_usd_m numeric, old_text text, new_text text, amount_evidence text,
  filled_at timestamptz not null default now());
alter table private.deal_gap_fill enable row level security;
revoke all on private.deal_gap_fill from public, anon, authenticated;

create temp table gap_rule (pat text, sponsor text, country text, evidence text) on commit drop;
-- sponsor: a reviewed story names this investor, and every reviewed story that does gives this one country (checked below).
insert into gap_rule values
('^aberdeen (asian|standard)','abrdn','United Kingdom','name'),
('^new india investment trust','abrdn','United Kingdom','https://www.aberdeeninvestments.com/en-gb/anii/about-us/company-details'),
('^abu dhabi investment authority','Abu Dhabi Investment Authority','United Arab Emirates','name'),
('^accel\M','Accel','United States','entity_alias / name'),
('^allianz','Allianz','Germany','name'),
('^alpha wave ventures','Alpha Wave Ventures','United States','name'),
('^amansa','Amansa Capital','Singapore','name'),
('^apac company xxiii','Bain Capital','United States','https://news.ventureintelligence.com/private-equity/bain-capital-sells-5.64%25-unitholding-in-embassy-office-parks-reit-for-rs.2%2C325-cr'),
('^ap asia opportunistic','Apollo Global','United States','https://news.ventureintelligence.com/private-equity/apollo-global-sells-jsw-cement-shares-worth-rs.568-cr'),
('^aranda','Temasek','Singapore','entity_alias'),
('^claymore investments','Temasek','Singapore','https://www.outlookbusiness.com/corporate/tpg-temasek-sell-nearly-13-stake-in-agarwals-health-care-for-2008-cr'),
('^dunearn','Dunearn Investments (Temasek)','Singapore','name'),
('^(bank of america|bofa)','Bank of America','United States','name'),
('^bayer','Bayer','Germany','name'),
('^bcp (asia|topco)','Blackstone','United States','entity_alias'),
('^blackstone','Blackstone','United States','name'),
('^brep asia','Blackstone','United States','https://bizzbuzz.news/corporate/blackstone-sells-33-crore-units-in-nexus-select-trust-for-rs4550-cr-1333404'),
('^epsilon bidco','Blackstone','United States','https://www.outlookbusiness.com/corporate/blackstone-group-exits-epl-ltd-sells-entire-2638-stake-for-2032-crore'),
('^birdseye','KKR','United States','https://www.avendus.com/about/newsroom/avendus-capital-advises-kkr-tr-capital-abg-capital-and-alpha-wave-on-a-usd-604-mn-stake-sale-in-lenskart-solutions'),
('^vertical holdings','KKR','United States','the story''s own headline: KKR-backed'),
('^maybach asia','KKR','United States','https://www.livelawbiz.com/pdf_upload/2026/10/22/sahrudaya-health-707668.pdf'),
('^(blackrock|ishares)','BlackRock','United States','name'),
('^bnp paribas','BNP Paribas','France','name'),
('^centella','TPG','United States','https://www.outlookbusiness.com/corporate/tpg-pares-666-stake-in-aster-dm-quality-care-for-4451-crore'),
('^hyperion','TPG','United States','https://www.outlookbusiness.com/corporate/tpg-temasek-sell-nearly-13-stake-in-agarwals-health-care-for-2008-cr'),
('^chiswick','GIC','Singapore','https://www.gic.com.sg/newsroom/all/gic-genus-smart-metering-platform/'),
('^government of singapore','Government of Singapore','Singapore','name'),
('^citadel securities','Citadel Securities','United States','name'),
('^citigroup','Citigroup','United States','name'),
('^craft emerging market fund pcc','Craft Emerging Market Fund PCC','Mauritius','name'),
('^fih mauritius','FIH Mauritius (Fairfax India)','Canada','name'),
('^fairbridge','Fairfax Financial','Canada','https://nsearchives.nseindia.com/corporate/THOMASCOOK_23052023123048_230405.pdf'),
('^(fgtfebp fiam|fidelity\s+(contrafund|insights|institutional|investment trust|rutland)|fmrc fidelity|variable insurance products fund ii contrafund)','Fidelity Investments','United States','name (US Fidelity funds)'),
('^fidelity funds','Fidelity International','United Kingdom','https://www.fidelityinternational.com/FILPS/Documents/en/current/mf.en.xx.LU0197229882.pdf'),
('^franklin templeton','Franklin Templeton','United States','name'),
('^general atlantic','General Atlantic','United States','entity_alias'),
('^goldman sachs','Goldman Sachs','United States','name'),
('^gqg','GQG Partners','United States','name'),
('^(government pension fund global|norges bank)','Norges Bank','Norway','name'),
('^hoechst','Sanofi','France','https://www.sebi.gov.in/sebi_data/commondocs/aventispa_p.pdf'),
('^hsbc','HSBC','United Kingdom','name'),
('^lg electronics','LG Electronics Inc','South Korea','name'),
('^lightspeed','Lightspeed','United States','name'),
('^morgan stanley','Morgan Stanley','United States','name'),
('^mylan','Mylan','United States','name'),
('^smallcap world','SMALLCAP World Fund','United States','name'),
('^new world fund','Capital Group','United States','fpi_registry: United States only'),
('^nomura','Nomura','Japan','name'),
('^norwest','Norwest','United States','name'),
('^orbimed','OrbiMed','United States','name'),
('^polunin','Polunin Capital Partners','United Kingdom','name'),
('^pru world fd inc. pgim','PGIM','United States','name'),
('^public sector pension','PSP Investments','Canada','fpi_registry: Canada only'),
('^ribbit','Ribbit Capital','United States','name'),
('^schaeffler','Schaeffler AG','Germany','name'),
('^schroder','Schroders Capital','United Kingdom','name'),
('^sequoia','Sequoia Capital','United States','name'),
('^sofina','Sofina','Belgium','name'),
('^steadview','Steadview Capital','United States','name'),
('^svf ii','SoftBank','Japan','entity_alias'),
('^tencent','Tencent','China','name'),
('^think india','Think Investments','United States','name'),
('^ubs ag','UBS','Switzerland','name'),
('^vanguard','Vanguard','United States','name'),
('^westbridge','WestBridge Capital','United States','name'),
-- registry: SEBI's FPI register gives one country for this exact name, and it is where the firm itself is based, not a fund centre.
('^monetary authority of singapore',null,'Singapore','fpi_registry'),
('^pabrai wagons',null,'United States','fpi_registry'),
('^pacific assets trust',null,'United Kingdom','fpi_registry'),
('^rbc asia',null,'Canada','fpi_registry'),
('^regal investment fund',null,'Australia','fpi_registry'),
('^retail employees superannuation',null,'Australia','fpi_registry'),
('^societe generale',null,'France','fpi_registry'),
('^t rowe price',null,'United States','fpi_registry'),
('^the prudential assurance',null,'United Kingdom','fpi_registry'),
('^the scottish oriental',null,'United Kingdom','fpi_registry'),
('^william blair',null,'United States','fpi_registry'),
-- page: the manager's or owner's own page, or a regulator or exchange filing.
('^copthall mauritius',null,'United States','https://www.jpmorgan.com/content/dam/jpm/global/disclosures/by-regulation/emir-igt-margin-regulatory-disclosure.pdf'),
('^df international partners',null,'United States','https://www.nishithdesai.com/Content/document/pdf/Quotes/Urban_Companys_188_Million_Series_F_Raising_Found.pdf (managed by Dragoneer); https://www.sec.gov/Archives/edgar/data/1602189/000095012324005231/0000950123-24-005231.txt'),
('^ghisallo',null,'United States','https://www.sec.gov/Archives/edgar/data/0001825214/0001172661-25-002192-index.html'),
('^habrok',null,'United Kingdom','https://open.endole.co.uk/insight/company/OC306047-habrok-capital-management-llp'),
('^hbm healthcare',null,'Switzerland','https://www.hbmhealthcare.com/en/contact'),
('^integrated core strategies',null,'United States','https://www.pngx.com.pg/wp-content/uploads/2023/11/231031-Form-603_Substantial-Shareholder-Notice-Newcrest-Mining-Millenium-Group-Companies.pdf (Millennium)'),
('^my asian opportunities',null,'Hong Kong','https://assets.disclosurequest.com/Archives/edgar/data/1461060/000146106026000004/0001461060-26-000004.txt (MY.Alpha)'),
('^north rock',null,'United States','https://assets.disclosurequest.com/Archives/edgar/data/1631067/000090514826002689/xslFormDX08/primary_doc.html; https://www.hedgeco.net/news/?p=87241'),
('^oxbow master',null,'Hong Kong','https://www.sec.gov/Archives/edgar/data/1848763/000119312521278650/d217829df1.htm; https://aum13f.com/firm/oxbow-capital-management-hk-limited'),
('^qualcomm ventures',null,'United States','https://www.qualcommventures.com/; https://www.qualcomm.com/contact'),
('^(redwheel|rwc) ',null,'United Kingdom','https://www.redwheel.com/'),
('^sei trust company as trustee obo wasatch',null,'United States','https://wasatchglobal.com/'),
('^st james''s place',null,'United Kingdom','https://www.sjp.co.uk/site-services/legal-information'),
('^tencore partners',null,'United States','https://formds.com/investment-advisers/tencore-partners-lp'),
('^theleme india',null,'United Kingdom','https://www.sec.gov/Archives/edgar/data/1864905/000091957423003711/0000919574-23-003711.txt'),
('^viridian asia',null,'Hong Kong','https://lei.bloomberg.com/leis/view/984500O2C55HC41A3612 (matched to the manager by name)');

create temp table gap_amount (id bigint, usd_m numeric, txt text, evidence text) on commit drop;
insert into gap_amount values
(654, 397.7, '₹3,500 crore', 'hidden duplicate 1004: 75% of Bharti Life for Rs 3,500 crore'),
(1260, 675, null, 'hidden duplicate 1174: ADIA unit''s own commitment, not the $1bn fund'),
(2263, 30, '$30 million', 'hidden duplicate 5717'),
(4035, 68.2, 'Rs 600 Cr', 'hidden duplicate 5751'),
(5134, 3000, '$3 billion', 'own headline and hidden duplicate 5474'),
(5140, 64.5, 'Rs 568 crore', 'https://news.ventureintelligence.com/private-equity/apollo-global-sells-jsw-cement-shares-worth-rs.568-cr'),
(41251, 396, 'Rs 3,488 crore', 'hidden duplicate 56298, from the exchange block-deal data'),
(45332, 400, '$400 million', 'own headline and hidden duplicate 55830'),
(80021, 1700, '$1.7 billion', 'hidden duplicate 69715: Brookfield buys PGP Glass from Blackstone'),
(97473, 235.3, 'Rs 2,070.89 crore', 'own source article: open offer value at full acceptance'),
(186014, 22.6, 'Rs 199 crore', 'hidden duplicate 179099');

do $$
declare bad text;
begin
  select string_agg(r.sponsor, ', ') into bad from gap_rule r where r.sponsor is not null and r.country is distinct from (
    select case when count(distinct c) = 1 then min(c) end from (select case investor_country when 'UAE' then 'United Arab Emirates' else investor_country end c
      from public.events where classifier = 'review' and investor_country is not null and investor = r.sponsor) x);
  if bad is not null then raise exception 'reviewed stories do not agree for: %', bad; end if;
  select string_agg(s.investor, ', ') into bad from public.stories s join gap_rule r on s.investor ~* r.pat
    where s.event_type in ('entry','exit') and coalesce(s.investor_country, '') = '' group by s.id having count(*) > 1 limit 1;
  if bad is not null then raise exception 'two rules match: %', bad; end if;
end $$;

insert into private.deal_gap_fill (event_id, old_country, new_country, country_basis, country_evidence)
select e.id, e.investor_country, r.country, case when r.sponsor is not null then 'reviewed story: ' || r.sponsor when r.evidence = 'fpi_registry' then 'registry' else 'page' end, r.evidence
from public.stories s join public.events e using (id) join gap_rule r on e.investor ~* r.pat
where e.event_type in ('entry','exit') and coalesce(e.published_at, e.fetched_at) > timestamptz '2026-12-23' - interval '12 months' and coalesce(e.investor_country, '') = ''
  and (r.evidence <> 'fpi_registry' or (select count(distinct f.country) = 1 from public.fpi_registry f where public.norm_name(f.name) = public.norm_name(e.investor)))
on conflict (event_id) do nothing;

insert into private.deal_gap_fill (event_id, old_usd_m, new_usd_m, old_text, new_text, amount_evidence)
select e.id, e.amount_usd_m, a.usd_m, e.amount_text, coalesce(e.amount_text, a.txt), a.evidence from gap_amount a join public.events e using (id) where e.amount_usd_m is null
on conflict (event_id) do update set old_usd_m = excluded.old_usd_m, new_usd_m = excluded.new_usd_m, old_text = excluded.old_text, new_text = excluded.new_text, amount_evidence = excluded.amount_evidence;

update public.events e set investor_country = f.new_country from private.deal_gap_fill f where f.event_id = e.id and f.new_country is not null and coalesce(e.investor_country, '') = '';
update public.events e set amount_usd_m = f.new_usd_m, amount_text = f.new_text from private.deal_gap_fill f where f.event_id = e.id and f.new_usd_m is not null and e.amount_usd_m is null;
