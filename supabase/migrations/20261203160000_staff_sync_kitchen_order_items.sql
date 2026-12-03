-- Create missing kitchen ticket rows from the order's saved item/station snapshots.
-- Safe to call repeatedly: existing order-item/station pairs are preserved.
create or replace function public.staff_sync_kitchen_order_items(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  rid uuid;
  role_name text;
  inserted_count integer := 0;
begin
  select o.restaurant_id, rm.role
    into rid, role_name
  from public.orders o
  join public.restaurant_members rm
    on rm.restaurant_id = o.restaurant_id
   and rm.user_id = (select auth.uid())
   and rm.is_active = true
  where o.id = p_order_id;

  if rid is null then
    raise exception 'Order not found or access denied';
  end if;

  if role_name not in ('owner', 'manager', 'kitchen') then
    raise exception 'Kitchen role required';
  end if;

  insert into public.kitchen_order_items
    (order_id, order_item_id, restaurant_id, station_id, status)
  select
    oi.order_id,
    oi.id,
    oi.restaurant_id,
    coalesce(oi.station_id, mi.station_id, mc.station_id),
    'accepted'
  from public.order_items oi
  left join public.menu_items mi on mi.id = oi.menu_item_id
  left join public.menu_categories mc on mc.id = mi.category_id
  join public.kitchen_stations ks
    on ks.id = coalesce(oi.station_id, mi.station_id, mc.station_id)
   and ks.restaurant_id = oi.restaurant_id
   and ks.active = true
  where oi.order_id = p_order_id
    and oi.restaurant_id = rid
    and not exists (
      select 1
      from public.kitchen_order_items koi
      where koi.order_item_id = oi.id
        and koi.station_id = ks.id
    );

  get diagnostics inserted_count = row_count;
  return jsonb_build_object('ok', true, 'created', inserted_count);
end;
$function$;

revoke execute on function public.staff_sync_kitchen_order_items(uuid) from PUBLIC;
revoke execute on function public.staff_sync_kitchen_order_items(uuid) from anon;
grant execute on function public.staff_sync_kitchen_order_items(uuid) to authenticated;
