-- Waiters can add water-bottle service charges to an unpaid running table order.
create or replace function public.staff_add_water_bottle_to_table_order(
  p_order_id uuid,
  p_price_paise integer,
  p_quantity integer default 1
)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  o public.orders%rowtype; member_role text; settings_row public.restaurant_settings%rowtype;
  item_row_id uuid; unit_price integer; new_subtotal bigint; new_tax bigint; new_service bigint; new_total bigint;
  next_status text; price_label text;
begin
  if p_quantity is null or p_quantity not between 1 and 50 then raise exception 'Quantity must be between 1 and 50'; end if;
  if p_price_paise is null or p_price_paise < 0 or p_price_paise > 10000000 then raise exception 'Water bottle price must be between ₹0 and ₹100,000'; end if;
  select rm.role into member_role from public.restaurant_members rm join public.orders x on x.restaurant_id=rm.restaurant_id
  where x.id=p_order_id and rm.user_id=(select auth.uid()) and rm.is_active=true;
  if member_role is null or member_role not in ('owner','manager','waiter') then raise exception 'Waiter or management role required'; end if;
  select * into o from public.orders where id=p_order_id for update;
  if o.id is null then raise exception 'Order not found'; end if;
  if o.table_id is null then raise exception 'This order is not linked to a dining table'; end if;
  if not exists(select 1 from public.restaurants r where r.id=o.restaurant_id and r.status='active') then raise exception 'Restaurant workspace is not active'; end if;
  if o.status in ('completed','cancelled','rejected') then raise exception 'This table order is already closed'; end if;
  if o.payment_status='paid' then raise exception 'This order is already paid; choose another unpaid running order'; end if;
  select * into settings_row from public.restaurant_settings where restaurant_id=o.restaurant_id;
  if settings_row.restaurant_id is null then raise exception 'Restaurant settings unavailable'; end if;
  unit_price:=p_price_paise;
  price_label:=case when unit_price=0 then 'Free' when unit_price=2000 then '+₹20' when unit_price=3000 then '+₹30' else 'Custom ₹'||to_char(unit_price/100.0,'FM999999990.00') end;
  insert into public.order_items(order_id,restaurant_id,menu_item_id,name_snapshot,variant_name_snapshot,unit_price_paise,quantity,line_total_paise,unit_cost_snapshot_paise,instructions,station_id,station_name)
  values(o.id,o.restaurant_id,null,'Water bottle ('||price_label||')',null,unit_price,p_quantity,unit_price*p_quantity,0,'Added by waiter from table water request',null,'Table service')
  returning id into item_row_id;
  new_subtotal:=o.subtotal_paise+unit_price*p_quantity;
  new_tax:=round(greatest(0,new_subtotal-o.discount_paise)*coalesce(settings_row.tax_rate_bps,0)/10000.0);
  new_service:=round(greatest(0,new_subtotal-o.discount_paise)*coalesce(settings_row.service_charge_bps,0)/10000.0);
  new_total:=greatest(0,new_subtotal-o.discount_paise)+new_tax+new_service+coalesce(settings_row.fee_paise,0);
  next_status:=case when o.status in ('ready','served') then 'accepted' else o.status end;
  update public.orders set subtotal_paise=new_subtotal,tax_paise=new_tax,service_charge_paise=new_service,total_paise=new_total,status=next_status,updated_at=now() where id=o.id;
  update public.payment_records set amount_paise=new_total,status='pending' where order_id=o.id and status<>'paid';
  insert into public.order_status_history(order_id,restaurant_id,from_status,to_status,actor_name,note)
  values(o.id,o.restaurant_id,o.status,next_status,member_role,'Waiter added '||p_quantity||' × Water bottle ('||price_label||') to the table bill');
  return jsonb_build_object('ok',true,'order_id',o.id,'order_no',o.order_no,'order_item_id',item_row_id,'item_name','Water bottle ('||price_label||')','quantity',p_quantity,'unit_price_paise',unit_price,'total_paise',new_total,'status',next_status);
end;
$function$;
revoke execute on function public.staff_add_water_bottle_to_table_order(uuid,integer,integer) from PUBLIC;
revoke execute on function public.staff_add_water_bottle_to_table_order(uuid,integer,integer) from anon;
grant execute on function public.staff_add_water_bottle_to_table_order(uuid,integer,integer) to authenticated;
