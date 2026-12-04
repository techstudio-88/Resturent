-- Read-only verification for RPCs referenced by the current Owner and Super Admin UI.
with required(function_name, identity_args) as (
 values
 ('platform_list_admins',''),
 ('platform_set_restaurant_status','uuid,text,text'),
 ('platform_manage_admin','text,boolean,text'),
 ('staff_resolve_assistance_request','uuid,boolean'),
 ('create_restaurant_invitation','uuid,text,text'),
 ('accept_restaurant_invitation','text'),
 ('owner_save_restaurant_payment_profile','uuid,text,text,text'),
 ('get_public_restaurant_payment_profile','text')
)
select r.function_name,
       p.oid::regprocedure::text as installed_signature,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_can_execute,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_can_execute,
       n.nspname as schema_name
from required r
left join pg_proc p on p.proname=r.function_name
left join pg_namespace n on n.oid=p.pronamespace
where p.pronamespace in ('public'::regnamespace,'tapmenu_private'::regnamespace)
order by r.function_name,installed_signature;

select n.nspname as schema_name,
       has_schema_privilege('authenticated',n.oid,'USAGE') as authenticated_has_usage
from pg_namespace n where n.nspname='tapmenu_private';

select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       has_table_privilege('anon',c.oid,'SELECT') as anon_can_select,
       has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_can_select
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in
 ('restaurant_invitations','restaurant_payment_profiles','assistance_requests','nfc_cards')
order by c.relname;
