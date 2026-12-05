-- Staff can append an available, simple menu item (for example bottled water)
-- to an existing unpaid running table order without creating a disconnected bill.
create or replace function public.staff_add_item_to_table_order(
  p_order_id uuid,
  p_menu_item_id uuid,
  p_quantity integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  o public.orders%rowtype;
  item public.menu_items%rowtype;
  member_role text;
  settings_row public.restaurant_settings%rowtype;
  station uuid;
  station_label text;
  item_row_id uuid;
  unit_price bigint;
  new_subtotal bigint;
  new_tax bigint;
  new_service bigint;
  new_total bigint;
  next_status text;
begin
  if p_quantity is null or p_quantity not between 1 and 50 then
    raise exception 'Quantity must be between 1 and 50';
  end if;

  select rm.role into member_role
  from public.restaurant_members rm
  join public.orders x on x.restaurant_id = rm.restaurant_id
  where x.id = p_order_id
    and rm.user_id = (select auth.uid())
    and rm.is_active = true;

  if member_role is null or member_role not in ('owner','manager','waiter') then
    raise exception 'Waiter or management role required';
  end if;

  select * into o from public.orders where id = p_order_id for update;
  if o.id is null then raise exception 'Order not found'; end if;\n  if o.table_id is null then raise exception 'This order is not linked to a dining table'; end if;\n  if not exists (select 1 from public.restaurants r where r.id = o.restaurant_id and r.status = 'active') then raise exception 'Restaurant workspace is not active'; end if;
  if o.status in ('completed','cancelled','rejected') then
    raise exception 'This table order is already closed';
  end if;
  if o.payment_status = 'paid' then
    raise exception 'This order is already paid; start a new order for the table';
  end if;

  select * into item
  from public.menu_items
  where id = p_menu_item_id
    and restaurant_id = o.restaurant_id
    and available = true;
  if item.id is null then raise exception 'Menu item is unavailable'; end if;

  if exists (
    select 1 from public.menu_item_variants v
    where v.item_id = item.id and v.restaurant_id = o.restaurant_id and v.available = true
  ) then
    raise exception 'This item has size variants; use the full order editor';
  end if;
  if exists (
    select 1 from public.menu_item_customization_groups mg
    join public.customization_groups g on g.id = mg.group_id and g.restaurant_id = mg.restaurant_id
    where mg.item_id = item.id and mg.restaurant_id = o.restaurant_id and g.min_select > 0
  ) then
    raise exception 'This item requires customizations; use the full order editor';
  end if;

  select * into settings_row from public.restaurant_settings where restaurant_id = o.restaurant_id;
  if settings_row.restaurant_id is null then raise exception 'Restaurant settings unavailable'; end if;

  unit_price := item.base_price_paise;
  station := coalesce(item.station_id, (select c.station_id from public.menu_categories c where c.id = item.category_id and c.restaurant_id = o.restaurant_id));
  if station is null then
    select ks.id into station from public.kitchen_stations ks
    where ks.restaurant_id = o.restaurant_id and ks.active = true order by ks.sort limit 1;
  end if;
  if station is null then
    insert into public.kitchen_stations(restaurant_id,name,sort)
    values(o.restaurant_id,'Kitchen',0) returning id into station;
  end if;
  select name into station_label from public.kitchen_stations where id = station and restaurant_id = o.restaurant_id;

  insert into public.order_items(
    order_id, restaurant_id, menu_item_id, name_snapshot, variant_name_snapshot,
    unit_price_paise, quantity, line_total_paise, instructions, station_id, station_name
  ) values (
    o.id, o.restaurant_id, item.id, item.name, null,
    unit_price, p_quantity, unit_price * p_quantity,
    'Added by waiter to table bill', station, coalesce(station_label,'')
  ) returning id into item_row_id;

  insert into public.kitchen_order_items(restaurant_id,order_id,order_item_id,station_id,status)
  values(o.restaurant_id,o.id,item_row_id,station,'accepted');

  new_subtotal := o.subtotal_paise + unit_price * p_quantity;
  new_tax := round(greatest(0,new_subtotal-o.discount_paise)*coalesce(settings_row.tax_rate_bps,0)/10000.0);
  new_service := round(greatest(0,new_subtotal-o.discount_paise)*coalesce(settings_row.service_charge_bps,0)/10000.0);
  new_total := greatest(0,new_subtotal-o.discount_paise)+new_tax+new_service+coalesce(settings_row.fee_paise,0);
  next_status := case when o.status in ('ready','served') then 'accepted' else o.status end;

  update public.orders
  set subtotal_paise = new_subtotal,
      tax_paise = new_tax,
      service_charge_paise = new_service,
      total_paise = new_total,
      status = next_status,
      updated_at = now()
  where id = o.id;

  update public.payment_records
  set amount_paise = new_total, status = 'pending'
  where order_id = o.id and status <> 'paid';

  insert into public.order_status_history(order_id,restaurant_id,from_status,to_status,actor_name,note)
  select o.id,o.restaurant_id,o.status,next_status,member_role,
         'Waiter added '||p_quantity||' × '||item.name||' to the table bill'
  where next_status <> o.status;

  return jsonb_build_object(
    'ok',true,'order_id',o.id,'order_no',o.order_no,'order_item_id',item_row_id,
    'item_name',item.name,'quantity',p_quantity,'total_paise',new_total,'status',next_status
  );
end;
$function$;

revoke execute on function public.staff_add_item_to_table_order(uuid,uuid,integer) from PUBLIC;
revoke execute on function public.staff_add_item_to_table_order(uuid,uuid,integer) from anon;
grant execute on function public.staff_add_item_to_table_order(uuid,uuid,integer) to authenticated;
