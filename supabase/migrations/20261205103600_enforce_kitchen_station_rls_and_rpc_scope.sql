-- Restrict kitchen staff reads and legacy RPCs to assigned station work windows.
create or replace function tapmenu_private.can_read_kitchen_station(target_restaurant uuid,target_station uuid)
returns boolean language plpgsql stable security definer set search_path to ''
as $function$
declare role_name text;
begin
 select rm.role into role_name from public.restaurant_members rm
 where rm.restaurant_id=target_restaurant and rm.user_id=(select auth.uid()) and rm.is_active=true limit 1;
 if role_name is null then return false; end if;
 if role_name<>'kitchen' then return true; end if;
 if not exists(select 1 from public.kitchen_station_staff kss where kss.restaurant_id=target_restaurant) then return true; end if;
 return target_station is not null and exists(select 1 from public.kitchen_station_staff kss
  where kss.restaurant_id=target_restaurant and kss.station_id=target_station and kss.user_id=(select auth.uid()));
end;$function$;
create or replace function tapmenu_private.can_read_kitchen_order(target_restaurant uuid,target_order uuid)
returns boolean language plpgsql stable security definer set search_path to ''
as $function$
declare role_name text;
begin
 select rm.role into role_name from public.restaurant_members rm
 where rm.restaurant_id=target_restaurant and rm.user_id=(select auth.uid()) and rm.is_active=true limit 1;
 if role_name is null then return false; end if;
 if role_name<>'kitchen' then return true; end if;
 if not exists(select 1 from public.kitchen_station_staff kss where kss.restaurant_id=target_restaurant) then return true; end if;
 return exists(select 1 from public.order_items oi
  left join public.menu_items mi on mi.id=oi.menu_item_id
  left join public.menu_categories mc on mc.id=mi.category_id
  join public.kitchen_station_staff kss on kss.restaurant_id=oi.restaurant_id
   and kss.station_id=coalesce(oi.station_id,mi.station_id,mc.station_id)
   and kss.user_id=(select auth.uid())
  where oi.restaurant_id=target_restaurant and oi.order_id=target_order);
end;$function$;
revoke all on function tapmenu_private.can_read_kitchen_station(uuid,uuid) from public,anon;
revoke all on function tapmenu_private.can_read_kitchen_order(uuid,uuid) from public,anon;
grant execute on function tapmenu_private.can_read_kitchen_station(uuid,uuid) to authenticated;
grant execute on function tapmenu_private.can_read_kitchen_order(uuid,uuid) to authenticated;
drop policy if exists order_items_member_read on public.order_items;
create policy order_items_member_read on public.order_items for select to authenticated
using(tapmenu_private.is_restaurant_member(restaurant_id) and tapmenu_private.can_read_kitchen_station(
 restaurant_id,coalesce(station_id,
 (select mi.station_id from public.menu_items mi where mi.id=order_items.menu_item_id),
 (select mc.station_id from public.menu_items mi join public.menu_categories mc on mc.id=mi.category_id where mi.id=order_items.menu_item_id))));
drop policy if exists kitchen_order_items_member_read on public.kitchen_order_items;
create policy kitchen_order_items_member_read on public.kitchen_order_items for select to authenticated
using(tapmenu_private.is_restaurant_member(restaurant_id) and tapmenu_private.can_read_kitchen_station(restaurant_id,station_id));
drop policy if exists orders_member_read on public.orders;
create policy orders_member_read on public.orders for select to authenticated
using(tapmenu_private.is_restaurant_member(restaurant_id) and tapmenu_private.can_read_kitchen_order(restaurant_id,id));
create or replace function public.staff_change_kitchen_status(p_order_id uuid,p_station_id uuid,p_to_status text)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare rid uuid; role_name text;
begin
 select o.restaurant_id,rm.role into rid,role_name from public.orders o
 join public.restaurant_members rm on rm.restaurant_id=o.restaurant_id
 where o.id=p_order_id and rm.user_id=(select auth.uid()) and rm.is_active=true;
 if rid is null then raise exception 'Order not found or access denied'; end if;
 if role_name not in ('owner','manager','kitchen') then raise exception 'Kitchen role required'; end if;
 if not exists(select 1 from public.kitchen_stations where id=p_station_id and restaurant_id=rid and active) then raise exception 'Invalid kitchen station'; end if;
 if role_name='kitchen' and not tapmenu_private.can_read_kitchen_station(rid,p_station_id) then raise exception 'This station is not assigned to your account'; end if;
 if p_to_status not in ('accepted','preparing','ready','completed','cancelled') then raise exception 'Invalid kitchen status'; end if;
 update public.kitchen_order_items set status=p_to_status,
 started_at=case when p_to_status='preparing' then coalesce(started_at,now()) else started_at end,
 ready_at=case when p_to_status='ready' then now() else ready_at end,
 completed_by=case when p_to_status in ('ready','completed') then (select auth.uid()) else completed_by end,
 completed_at=case when p_to_status in ('ready','completed') then now() else completed_at end
 where order_id=p_order_id and station_id=p_station_id;
 if not found then raise exception 'No items for this station'; end if;
 return jsonb_build_object('ok',true);
end;$function$;
create or replace function public.staff_sync_kitchen_order_items(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare rid uuid; role_name text; inserted_count integer:=0;
begin
 select o.restaurant_id,rm.role into rid,role_name from public.orders o
 join public.restaurant_members rm on rm.restaurant_id=o.restaurant_id and rm.user_id=(select auth.uid()) and rm.is_active=true
 where o.id=p_order_id;
 if rid is null then raise exception 'Order not found or access denied'; end if;
 if role_name not in ('owner','manager','kitchen') then raise exception 'Kitchen role required'; end if;
 insert into public.kitchen_order_items(order_id,order_item_id,restaurant_id,station_id,status)
 select oi.order_id,oi.id,oi.restaurant_id,coalesce(oi.station_id,mi.station_id,mc.station_id),'accepted'
 from public.order_items oi left join public.menu_items mi on mi.id=oi.menu_item_id
 left join public.menu_categories mc on mc.id=mi.category_id
 join public.kitchen_stations ks on ks.id=coalesce(oi.station_id,mi.station_id,mc.station_id)
  and ks.restaurant_id=oi.restaurant_id and ks.active=true
 where oi.order_id=p_order_id and oi.restaurant_id=rid
 and (role_name<>'kitchen' or not exists(select 1 from public.kitchen_station_staff where restaurant_id=rid)
  or exists(select 1 from public.kitchen_station_staff kss where kss.restaurant_id=rid and kss.station_id=ks.id and kss.user_id=(select auth.uid())))
 and not exists(select 1 from public.kitchen_order_items koi where koi.order_item_id=oi.id and koi.station_id=ks.id);
 get diagnostics inserted_count=row_count;
 return jsonb_build_object('ok',true,'created',inserted_count);
end;$function$;
