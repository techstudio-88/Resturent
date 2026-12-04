-- TapMenu production security verification (read-only).
-- Run in the Supabase SQL Editor after applying the intended migrations.
-- Review every returned row; an empty result is not proof that all product-specific controls are correct.

-- 1) Expected private/public security RPCs and their execution grants.
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('public','get_my_tapmenu_context'),
  ('public','get_my_billing_context'),
  ('public','create_restaurant_workspace'),
  ('public','platform_upsert_plan'),
  ('public','platform_review_billing_payment'),
  ('public','platform_set_restaurant_status'),
  ('public','platform_list_admins'),
  ('public','platform_manage_admin'),
  ('public','staff_update_team_member'),
  ('public','get_restaurant_team_audit'),
  ('tapmenu_private','is_platform_admin'),
  ('tapmenu_private','guard_active_restaurant_order_insert')
)
order by n.nspname, p.proname;

-- 2) RLS status for high-value tenant and platform tables.
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as force_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r','p')
  and c.relname in (
    'restaurants','restaurant_members','subscriptions','subscription_plans',
    'orders','order_items','tables','menu_items','inventory_items',
    'inventory_movements','customer_feedback','support_requests',
    'billing_payment_submissions','platform_billing_settings'
  )
order by c.relname;

-- 3) Tenant-scoped RLS policy definitions.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'restaurants','restaurant_members','subscriptions','orders','order_items',
    'tables','menu_items','inventory_items','inventory_movements',
    'customer_feedback','support_requests','billing_payment_submissions',
    'platform_billing_settings'
  )
order by tablename, policyname;

-- 4) Suspension guard trigger must exist and be enabled.
select
  t.tgname as trigger_name,
  t.tgenabled as enabled_state,
  pg_get_triggerdef(t.oid) as trigger_definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'orders'
  and not t.tgisinternal
  and t.tgname = 'orders_require_active_restaurant';

-- 5) Platform administrator table and bootstrap count (no email/PII returned).
select
  to_regclass('tapmenu_private.platform_admins') as platform_admins_table,
  case when to_regclass('tapmenu_private.platform_admins') is null then null
       else (select count(*) from tapmenu_private.platform_admins) end as platform_admin_count;

-- 6) Restaurant status constraints must permit the suspended state.
select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.restaurants'::regclass
  and contype = 'c'
  and pg_get_constraintdef(oid) ilike '%status%';

-- 7) Payment-proof bucket must be private and its object policies must be tenant/admin scoped.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'tapmenu-payment-proofs';

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
order by policyname;

-- 8) Important uniqueness and lookup indexes.
select schemaname, tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in ('billing_payment_submissions','orders','inventory_movements')
order by tablename, indexname;
