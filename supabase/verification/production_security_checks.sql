-- TapMenu production security verification (read-only).
-- Run in the Supabase SQL Editor after applying the intended migrations.
-- These are evidence queries, not an automated certification. Review every result and
-- investigate any missing object, unexpected grant, disabled RLS, or broad policy.

-- 1) Required security RPCs: report missing routines as well as their grants.
with expected(schema_name,function_name) as (
  values
    ('public','get_my_tapmenu_context'),
    ('public','get_restaurant_team'),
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
    ('assistance_requests'),('branches'),('billing_payment_submissions'),('coupons'),
    ('customer_feedback'),('customization_groups'),('customization_options'),
    ('employee_assignments'),('employees'),('food_assets'),('inventory_items'),
    ('inventory_movements'),('inventory_order_consumption'),('kitchen_order_items'),
    ('kitchen_stations'),('menu_categories'),('menu_item_customization_groups'),
    ('menu_item_recipes'),('menu_item_variants'),('menu_items'),('nfc_cards'),
    ('notifications'),('order_item_customizations'),('order_item_recipe_snapshots'),
    ('order_status_history'),('order_items'),('orders'),('payment_records'),
    ('platform_audit_logs'),('platform_billing_settings'),('platform_config'),('profiles'),
    ('restaurant_invites'),('restaurant_members'),('restaurant_settings'),('restaurants'),
    ('subscription_plans'),('subscriptions'),('support_requests'),('tables'),
    ('workspace_access_requests')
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
    'assistance_requests','branches','billing_payment_submissions','coupons',
    'customer_feedback','customization_groups','customization_options',
    'employee_assignments','employees','food_assets','inventory_items',
    'inventory_movements','inventory_order_consumption','kitchen_order_items',
    'kitchen_stations','menu_categories','menu_item_customization_groups',
    'menu_item_recipes','menu_item_variants','menu_items','nfc_cards',
    'notifications','order_item_customizations','order_item_recipe_snapshots',
    'order_status_history','order_items','orders','payment_records',
    'platform_audit_logs','platform_billing_settings','platform_config','profiles',
    'restaurant_invites','restaurant_members','restaurant_settings','restaurants',
    'subscription_plans','subscriptions','support_requests','tables',
    'workspace_access_requests'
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
    ('assistance_requests','tenant_active_write_guard'),
    ('branches','tenant_active_write_guard'),
    ('coupons','tenant_active_write_guard'),
    ('customer_feedback','tenant_active_write_guard'),
    ('customization_groups','tenant_active_write_guard'),
    ('customization_options','tenant_active_write_guard'),
    ('employee_assignments','tenant_active_write_guard'),
    ('employees','tenant_active_write_guard'),
    ('food_assets','tenant_active_write_guard'),
    ('inventory_items','tenant_active_write_guard'),
    ('inventory_movements','tenant_active_write_guard'),
    ('inventory_order_consumption','tenant_active_write_guard'),
    ('kitchen_order_items','tenant_active_write_guard'),
    ('kitchen_stations','tenant_active_write_guard'),
    ('menu_categories','tenant_active_write_guard'),
    ('menu_item_customization_groups','tenant_active_write_guard'),
    ('menu_item_recipes','tenant_active_write_guard'),
    ('menu_item_variants','tenant_active_write_guard'),
    ('menu_items','tenant_active_write_guard'),
    ('nfc_cards','tenant_active_write_guard'),
    ('notifications','tenant_active_write_guard'),
    ('order_item_customizations','tenant_active_write_guard'),
    ('order_item_recipe_snapshots','tenant_active_write_guard'),
    ('order_status_history','tenant_active_write_guard'),
    ('orders','tenant_active_write_guard'),
    ('order_items','tenant_active_write_guard'),
    ('payment_records','tenant_active_write_guard'),
    ('restaurant_invites','tenant_active_write_guard'),
    ('restaurant_members','tenant_active_write_guard'),
    ('restaurant_settings','tenant_active_write_guard'),
    ('tables','tenant_active_write_guard')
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
    ('assistance_requests'),('branches'),('coupons'),('customer_feedback'),
    ('customization_groups'),('customization_options'),('employee_assignments'),
    ('employees'),('food_assets'),('inventory_items'),('inventory_movements'),
    ('inventory_order_consumption'),('kitchen_order_items'),('kitchen_stations'),
    ('menu_categories'),('menu_item_customization_groups'),('menu_item_recipes'),
    ('menu_item_variants'),('menu_items'),('nfc_cards'),('notifications'),
    ('order_item_customizations'),('order_item_recipe_snapshots'),
    ('order_status_history'),('order_items'),('orders'),('payment_records'),
    ('restaurant_invites'),('restaurant_members'),('restaurant_settings'),('tables')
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


-- 11) Exhaustive tenant-table discovery: every public table carrying restaurant_id
-- is listed, even if it was omitted from the hand-maintained application inventory.
-- A missing RLS policy/guard is a review item, not proof of exploitability.
with tenant_tables as (
  select c.oid,c.relname,c.relrowsecurity,c.relforcerowsecurity
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public'
    and c.relkind in ('r','p')
    and exists (
      select 1 from information_schema.columns col
      where col.table_schema='public'
        and col.table_name=c.relname
        and col.column_name='restaurant_id'
    )
)
select
  tt.relname as table_name,
  tt.relrowsecurity as rls_enabled,
  tt.relforcerowsecurity as force_rls,
  exists (
    select 1 from pg_trigger t
    where t.tgrelid=tt.oid
      and not t.tgisinternal
      and t.tgname='tenant_active_write_guard'
      and t.tgenabled in ('O','A')
  ) as suspension_write_guard_enabled,
  tt.relname in (
    'subscriptions','billing_payment_submissions','support_requests','platform_audit_logs'
  ) as intentionally_exempt_from_suspension_guard,
  coalesce((
    select string_agg(
      format('%s [%s] roles=%s USING=%s CHECK=%s',
        p.policyname,p.cmd,array_to_string(p.roles,','),
        coalesce(p.qual,'<none>'),coalesce(p.with_check,'<none>')),
      E'\\n' order by p.policyname
    )
    from pg_policies p
    where p.schemaname='public' and p.tablename=tt.relname
  ),'<NO POLICIES>') as policy_inventory
from tenant_tables tt
order by tt.relname;

-- 12) Broad tenant-table policies require explicit review. TRUE is not automatically
-- unsafe (some reference/configuration tables are intentionally readable), but any
-- matching row must be checked against the table's data sensitivity and write paths.
select schemaname,tablename,policyname,roles,cmd,qual,with_check
from pg_policies
where schemaname='public'
  and tablename in (
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public'
      and c.relkind in ('r','p')
      and exists (
        select 1 from information_schema.columns col
        where col.table_schema='public'
          and col.table_name=c.relname
          and col.column_name='restaurant_id'
      )
  )
  and (
    lower(coalesce(qual,'')) in ('true','(true)')
    or lower(coalesce(with_check,'')) in ('true','(true)')
  )
order by tablename,policyname;
