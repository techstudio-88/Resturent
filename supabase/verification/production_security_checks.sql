-- TapMenu production security verification (read-only).
-- Run in the Supabase SQL Editor after applying the intended migrations.
-- These are evidence queries, not an automated certification. Review every result and
-- investigate any missing object, unexpected grant, disabled RLS, or broad policy.

-- 1) Required security RPCs: report missing routines as well as their grants.
with expected(schema_name,function_name) as (
  values
    ('public','get_my_tapmenu_context'),
    ('public','staff_sync_kitchen_order_items'),
    ('public','staff_adjust_inventory'),
    ('public','staff_save_menu_recipe'),
    ('public','get_inventory_movements'),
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
    ('tapmenu_private','guard_active_restaurant_order_insert'),
    ('tapmenu_private','assert_restaurant_active'),
    ('tapmenu_private','guard_active_restaurant_write'),
    ('tapmenu_private','consume_order_recipe_stock'),
    ('tapmenu_private','restore_order_recipe_stock'),
    ('tapmenu_private','on_kitchen_item_start_consume_stock'),
    ('tapmenu_private','on_order_cancel_restore_stock'),
    ('tapmenu_private','snapshot_order_item_recipe')
)
select
  e.schema_name,
  e.function_name,
  p.oid is not null as function_exists,
  case when p.oid is not null then pg_get_function_identity_arguments(p.oid) end as arguments,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  case when p.oid is not null then has_function_privilege('anon',p.oid,'EXECUTE') end as anon_can_execute,
  case when p.oid is not null then has_function_privilege('authenticated',p.oid,'EXECUTE') end as authenticated_can_execute
from expected e
left join pg_namespace n on n.nspname=e.schema_name
left join pg_proc p on p.pronamespace=n.oid and p.proname=e.function_name
order by e.schema_name,e.function_name,p.oid;

-- 2) Required tenant/platform tables and RLS status; missing tables remain visible.
with expected(table_name) as (
  values
    ('restaurants'),('restaurant_members'),('subscriptions'),('subscription_plans'),
    ('orders'),('order_items'),('tables'),('menu_items'),('inventory_items'),
    ('inventory_movements'),('inventory_order_consumption'),('order_item_recipe_snapshots'),
    ('menu_item_recipes'),('kitchen_order_items'),('kitchen_stations'),('menu_categories'),
    ('inventory_movements'),('inventory_order_consumption'),('order_item_recipe_snapshots'),
    ('restaurant_settings'),('customer_feedback'),('support_requests'),
    ('billing_payment_submissions'),('platform_billing_settings')
)
select
  e.table_name,
  c.oid is not null as table_exists,
  coalesce(c.relrowsecurity,false) as rls_enabled,
  coalesce(c.relforcerowsecurity,false) as force_rls
from expected e
left join pg_namespace n on n.nspname='public'
left join pg_class c on c.relnamespace=n.oid and c.relname=e.table_name and c.relkind in ('r','p')
order by e.table_name;

-- 3) Tenant-scoped RLS policy definitions. Review both USING and WITH CHECK expressions.
select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_policies
where schemaname='public'
  and tablename in (
    'restaurants','restaurant_members','subscriptions','orders','order_items',
    'tables','menu_categories','menu_items','kitchen_stations','kitchen_order_items',
    'menu_item_recipes','restaurant_settings','restaurant_members','inventory_items','inventory_movements',
    'inventory_order_consumption','order_item_recipe_snapshots','customer_feedback','support_requests','billing_payment_submissions',
    'platform_billing_settings'
  )
order by tablename,policyname;

-- 4) Suspension guard trigger: always return a row, including when missing/disabled.
select
  exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='orders'
      and not t.tgisinternal and t.tgname='orders_require_active_restaurant'
  ) as trigger_exists,
  (
    select t.tgenabled
    from pg_trigger t
    join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='orders'
      and not t.tgisinternal and t.tgname='orders_require_active_restaurant'
    limit 1
  ) as enabled_state,
  (
    select pg_get_triggerdef(t.oid)
    from pg_trigger t
    join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='orders'
      and not t.tgisinternal and t.tgname='orders_require_active_restaurant'
    limit 1
  ) as trigger_definition;



-- 5) Business-critical automation triggers: order-item recipe snapshots, stock consumption,
-- cancellation restoration, and tenant write protection. Missing triggers remain visible.
with expected(table_name,trigger_name) as (
  values
    ('orders','orders_require_active_restaurant'),
    ('orders','order_cancel_restores_recipe_stock'),
    ('order_items','snapshot_recipe_on_order_item_insert'),
    ('kitchen_order_items','kitchen_item_start_consumes_recipe_stock'),
    ('orders','tenant_active_write_guard'),
    ('order_items','tenant_active_write_guard'),
    ('kitchen_order_items','tenant_active_write_guard'),
    ('kitchen_stations','tenant_active_write_guard'),
    ('tables','tenant_active_write_guard'),
    ('menu_categories','tenant_active_write_guard'),
    ('menu_items','tenant_active_write_guard'),
    ('menu_item_recipes','tenant_active_write_guard'),
    ('inventory_items','tenant_active_write_guard'),
    ('inventory_movements','tenant_active_write_guard'),
    ('inventory_order_consumption','tenant_active_write_guard'),
    ('order_item_recipe_snapshots','tenant_active_write_guard'),
    ('customer_feedback','tenant_active_write_guard'),
    ('restaurant_settings','tenant_active_write_guard'),
    ('restaurant_members','tenant_active_write_guard')
)
select
  e.table_name,
  e.trigger_name,
  c.oid is not null as table_exists,
  t.oid is not null as trigger_exists,
  t.tgenabled as enabled_state,
  case when t.oid is not null then pg_get_triggerdef(t.oid) end as trigger_definition
from expected e
left join pg_class c on c.oid=to_regclass('public.' || e.table_name)
left join pg_trigger t on t.tgrelid=c.oid and not t.tgisinternal and t.tgname=e.trigger_name
order by e.table_name,e.trigger_name;

-- 6) Operational tenant-write guards. Every listed table should show an enabled trigger
-- when that table exists and carries restaurant_id. Missing table triggers need review.
with expected(table_name) as (
  values
    ('orders'),('order_items'),('kitchen_order_items'),('kitchen_stations'),
    ('tables'),('menu_categories'),('menu_items'),('menu_item_recipes'),
    ('inventory_items'),('inventory_movements'),('inventory_order_consumption'),
    ('order_item_recipe_snapshots'),('customer_feedback'),('restaurant_settings'),('restaurant_members')
)
select
  e.table_name,
  to_regclass('public.' || e.table_name) is not null as table_exists,
  exists (
    select 1
    from information_schema.columns col
    where col.table_schema='public'
      and col.table_name=e.table_name
      and col.column_name='restaurant_id'
  ) as has_restaurant_id,
  t.tgname,
  t.tgenabled,
  case when t.oid is not null then pg_get_triggerdef(t.oid) end as trigger_definition
from expected e
left join pg_class c on c.oid=to_regclass('public.' || e.table_name)
left join pg_trigger t on t.tgrelid=c.oid
  and not t.tgisinternal
  and t.tgname='tenant_active_write_guard'
order by e.table_name;

-- 7) Platform administrator table presence and count from catalogs (no email/PII returned).
select
  to_regclass('tapmenu_private.platform_admins') as platform_admins_table,
  (select count(*) from pg_class c
   join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='tapmenu_private' and c.relname='platform_admins'
     and c.relkind in ('r','p')) as platform_admins_relation_count;

-- 8) Restaurant status constraints. Confirm the definition explicitly allows 'suspended'.
select conname,pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid=to_regclass('public.restaurants')
  and contype='c'
  and pg_get_constraintdef(oid) ilike '%status%';

-- 9) Payment-proof bucket presence/privacy and storage object policies.
select
  exists(select 1 from storage.buckets where id='tapmenu-payment-proofs') as bucket_exists,
  (select public from storage.buckets where id='tapmenu-payment-proofs') as bucket_is_public,
  (select file_size_limit from storage.buckets where id='tapmenu-payment-proofs') as file_size_limit,
  (select allowed_mime_types from storage.buckets where id='tapmenu-payment-proofs') as allowed_mime_types;

select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_policies
where schemaname='storage' and tablename='objects'
order by policyname;

-- 10) Important uniqueness and lookup indexes.
select schemaname,tablename,indexname,indexdef
from pg_indexes
where schemaname='public'
  and tablename in ('billing_payment_submissions','orders','inventory_movements')
order by tablename,indexname;
