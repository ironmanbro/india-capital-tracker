-- The official registration of every name in an investor group, in one read: hundreds of names do not fit in a web address.
create index if not exists ifsca_entities_name_idx on public.ifsca_entities (name);
create or replace view public.group_regs with (security_invoker = true) as
select g.canonical, 'NSDL' as list, f.name, f.reg_no, f.registered_on as on_date, case when f.status <> 'Registered' then f.status end as gone
from entity_group g join entity_alias a on a.group_id = g.id join fpi_registry f on f.name = any (array[a.alias, upper(a.alias)])
where g.kind = 'investor' and a.status = 'confirmed' and a.relation <> 'part_of'
union
select g.canonical, 'IFSCA', f.name, f.reg_no, f.reg_date, case when f.category ~* 'surrender|cancel' then 'surrendered or cancelled' end
from entity_group g join entity_alias a on a.group_id = g.id join ifsca_entities f on f.name = any (array[a.alias, upper(a.alias)])
where g.kind = 'investor' and a.status = 'confirmed' and a.relation <> 'part_of';
grant select on public.group_regs to anon, authenticated;
