-- Expand suspension enforcement to every tenant-owned operational table currently
-- represented in the application schema. Billing, support and platform audit remain
-- available so suspended restaurants can resolve their account status.
-- Safe on schema variants: a trigger is attached only when the table and restaurant_id exist.

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'assistance_requests',
    'branches',
    'coupons',
    'customer_feedback',
    'customization_groups',
    'customization_options',
    'employee_assignments',
    'employees',
    'food_assets',
    'inventory_items',
    'kitchen_order_items',
    'kitchen_stations',
    'menu_categories',
    'menu_item_customization_groups',
    'menu_item_recipes',
    'menu_item_variants',
    'menu_items',
    'nfc_cards',
    'notifications',
    'order_item_customizations',
    'order_status_history',
    'orders',
    'order_items',
    'payment_records',
    'restaurant_invites',
    'restaurant_members',
    'restaurant_settings',
    'tables'
  ]
  loop
    if to_regclass('public.' || v_table) is not null
       and exists (
         select 1
         from information_schema.columns c
         where c.table_schema = 'public'
           and c.table_name = v_table
           and c.column_name = 'restaurant_id'
       )
    then
      execute format('drop trigger if exists tenant_active_write_guard on public.%I', v_table);
      execute format(
        'create trigger tenant_active_write_guard before insert or update or delete on public.%I for each row execute function tapmenu_private.guard_active_restaurant_write()',
        v_table
      );
    end if;
  end loop;
end;
$$;

-- Explicit exclusions are intentional:
-- subscriptions, billing_payment_submissions, support_requests and platform_audit_logs
-- must remain writable/readable through their own narrowly-scoped policies/RPCs while
-- a restaurant is suspended. This trigger is an additional suspension control, not RLS.
