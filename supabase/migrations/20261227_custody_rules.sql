-- The site shows only rules about foreign custody: FPI, FVCI, FDI, NRI/OCI, custodians and DDPs, and tax or KYC for non-residents.
-- IFSCA (GIFT City) documents are hidden, not deleted: to bring them back, recreate public.stories without the "where".
create or replace function public.is_custody_rule(regulator text, title text, summary text, instruments text[])
returns boolean language sql immutable parallel safe set search_path = '' as $$
  select coalesce(regulator, '') <> 'IFSCA'
    and (coalesce(instruments, '{}') && array['FPI','FDI','FVCI']
      or coalesce(title, '') || ' ' || coalesce(summary, '') ~* '\m(fpis?|foreign portfolio|fvcis?|foreign venture|custodians?|custody|designated depository participants?|ddps?|non-?residents?|nris?|ocis?|foreign (direct )?invest\w*|foreign nationals?|outside india|depository receipts?|fatca|crs|p-notes?|offshore derivative|\(debt instruments\)|vostro)\M')
    -- About Indian money going out, bank set-up, penalties or IFSCA, even when tagged FDI or FPI.
    and coalesce(title, '') !~* '(overseas investment|overseas funds|guarantee|wholly owned subsidiar|compounding|cross border merger|borrowing and lending|external commercial|international financial services cent\w+ (\(ifsc|authority)|\mifsca\M)'
$$;

create or replace view public.stories as
select * from public.stories_cache
where event_type is distinct from 'regulation' or public.is_custody_rule(regulator, title, summary, instruments);

-- Headlines about rule changes that are proposed or announced. They come from the news collector unreviewed, so the page labels them as media reports.
create or replace view public.rule_news as
select id, title, url, source_name, published_at,
  case when title ~* '\msebi\M' then 'SEBI' when title ~* '\m(rbi|reserve bank)\M' then 'RBI' when title ~* '\mcbdt\M' then 'CBDT' when title ~* '\mdpiit\M' then 'DPIIT' else 'Government' end as regulator,
  case when title ~* '\m(propos\w*|plans?|planning|mulls?|mulling|may|might|could|consult\w*|draft|likely|consider\w*|to (review|discuss|ease|allow|simplify|scrap|remove|relax|cut|raise|tighten)|backs|recommends?|seeks?|wants|moves to|targets|soon|coming|pre-?budget|under review)\M'
      or title !~* '\m(eases|eased|scraps|scrapped|removes|removed|allows|allowed|notif\w+|approves|approved|introduces|introduced|issues|issued|extends|changes|changed|opens|opened|lifts|raises|hikes|cuts|simplifies|clarifies|updates|spells|permits|relaxes|tightens|amends)\M'
    then 'proposed' else 'announced' end as stage
from public.events
where source = 'news' and duplicate_of is null and published_at > now() - interval '120 days'
  and title ~* '\m(sebi|rbi|reserve bank|cbdt|dpiit|finance ministry|govt|government|cabinet|budget)\M'
  and title ~* '\m(fpis?|foreign portfolio|foreign investors?|fvcis?|custodians?|fdi|foreign direct|nris?|ocis?|ddps?|non-?residents?|p-notes?)\M'
  and title ~* '\m(rules?|norms?|framework|limits?|caps?|kyc|disclosures?|registration|onboarding|tax|ltcg|circular|regulations?|settlement|route|guidelines|treaty|paperwork)\M'
  and title ~* '\m(propos\w*|plans?|mulls?|may|consult\w*|draft|likely|consider\w*|review\w*|backs|recommends?|seeks?|wants|moves|targets|eas(e|es|ed|ing)|relax\w*|remov\w*|scrap\w*|allow\w*|notif\w*|approv\w*|chang\w*|amend\w*|extend\w*|simplif\w*|tighten\w*|introduc\w*|issues?|lifts?|raises?|hikes?|cuts?|rollback|clarif\w*|permits?|open(s|ed)|discuss|spells|updates?)\M'
  and title !~* '\m(ifsca|ifsc|gift city|settles|settlement order|penalt\w+|fined|barred|probe|former|opinion|explained|founder|q&a|stocks? to (buy|watch))\M';

revoke all on public.rule_news from anon, authenticated;
grant select on public.rule_news to anon, authenticated;
notify pgrst, 'reload schema';
