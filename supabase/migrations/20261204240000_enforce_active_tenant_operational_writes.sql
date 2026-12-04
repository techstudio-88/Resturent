-- Enforce tenant suspension at the database boundary for operational writes.
-- Billing, support, platform administration and audit writes intentionally remain available.
create or replace function tapmenu_private.assert_restaurant_active(p_restaurant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare tenant_status text;
begin
  if p_restaurant_id is null then
    raise exception 'Restaurant workspace is required.';
  end if;

  select r.status into tenant_status
  from public.restaurants r
  where r.id = p_restaurant_id
  for share;

  if not found then
    raise exception 'Restaurant workspace not found.';
  end if;
  if tenant_status is distinct from 'active' then
    raise exception 'This restaurant workspace is suspended or inactive. Operational changes are disabled.';
  end if;
end;
$$;

revoke all on function tapmenu_private.assert_restaurant_active(uuid) from public, anon, authenticated;

create or replace function tapmenu_private.guard_active_restaurant_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_tenant_id uuid;
  new_tenant_id uuid;
begin
  if tg_op in ('UPDATE','DELETE') then
    old_tenant_id := nullif(to_jsonb(old) ->> 'restaurant_id', '')::uuid;
    perform tapmenu_private.assert_restaurant_active(old_tenant_id);
  end if;

  if tg_op in ('INSERT','UPDATE') then
    new_tenant_id := nullif(to_jsonb(new) ->> 'restaurant_id', '')::uuid;
    if tg_op = 'UPDATE' and old_tenant_id is distinct from new_tenant_id then
      raise exception 'Moving operational records between restaurant workspaces is not allowed.';
    end if;
    perform tapmenu_private.assert_restaurant_active(new_tenant_id);
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
revoke all on function tapmenu_private.guard_active_restaurant_write() from public, anon, authenticated;

-- Attach only to tenant-owned operational tables that carry restaurant_id.
-- Do not attach to restaurants (platform status controls), subscriptions/billing,
-- support requests, platform audit logs, or payment submissions.
do $$
declare v_table text;
begin
  foreach v_table in array array[
    'orders',
    'order_items',
    'kitchen_order_items',
    'kitchen_stations',
    'tables',
    'menu_categories',
    'menu_items',
    'menu_item_recipes',
    'inventory_items',
    'inventory_movements',
    'inventory_order_consumption',
    'order_item_recipe_snapshots',
    'customer_feedback',
    'restaurant_settings',
    'restaurant_members'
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

-- Existing order insert guard remains as a named, explicit defense-in-depth check.
-- The new generic trigger also covers order updates and related operational rows.
