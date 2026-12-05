-- Station-specific kitchen staff assignments and item-level completion history.
create table if not exists public.kitchen_station_staff (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  station_id uuid not null references public.kitchen_stations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint kitchen_station_staff_station_user_key unique (station_id,user_id)
);
create index if not exists kitchen_station_staff_restaurant_user_idx on public.kitchen_station_staff(restaurant_id,user_id);
alter table public.kitchen_station_staff enable row level security;
drop policy if exists kitchen_station_staff_read on public.kitchen_station_staff;
create policy kitchen_station_staff_read on public.kitchen_station_staff for select to authenticated
using (user_id=(select auth.uid()) or tapmenu_private.is_restaurant_manager(restaurant_id));
grant select on public.kitchen_station_staff to authenticated;
alter table public.kitchen_order_items
  add column if not exists completed_by uuid references auth.users(id) on delete set null,
  add column if not exists completed_at timestamptz;

create or replace function public.staff_list_kitchen_station_assignments()
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare rid uuid; role_name text; result jsonb;
begin
 select rm.restaurant_id,rm.role into rid,role_name from public.restaurant_members rm
 where rm.user_id=(select auth.uid()) and rm.is_active=true order by rm.created_at asc limit 1;
 if rid is null or role_name not in ('owner','manager') then raise exception 'Owner or manager role required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'user_id',rm.user_id,'display_name',p.display_name,'role',rm.role,
  'station_ids',coalesce((select jsonb_agg(kss.station_id order by ks.sort,ks.name)
   from public.kitchen_station_staff kss join public.kitchen_stations ks on ks.id=kss.station_id
   where kss.restaurant_id=rid and kss.user_id=rm.user_id and ks.active=true),'[]'::jsonb)
 ) order by p.display_name),'[]'::jsonb) into result
 from public.restaurant_members rm join public.profiles p on p.id=rm.user_id and p.disabled_at is null
 where rm.restaurant_id=rid and rm.is_active=true and rm.role='kitchen';
 return result;
end;$function$;

create or replace function public.staff_assign_kitchen_station(p_user_id uuid,p_station_id uuid,p_assigned boolean)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare rid uuid; role_name text;
begin
 select rm.restaurant_id,rm.role into rid,role_name from public.restaurant_members rm
 where rm.user_id=(select auth.uid()) and rm.is_active=true order by rm.created_at asc limit 1;
 if rid is null or role_name not in ('owner','manager') then raise exception 'Owner or manager role required'; end if;
 if not exists(select 1 from public.restaurant_members rm join public.profiles p on p.id=rm.user_id and p.disabled_at is null
  where rm.restaurant_id=rid and rm.user_id=p_user_id and rm.is_active=true and rm.role='kitchen')
 then raise exception 'Active kitchen staff member not found'; end if;
 if not exists(select 1 from public.kitchen_stations ks where ks.id=p_station_id and ks.restaurant_id=rid and ks.active=true)
 then raise exception 'Active station not found'; end if;
 if p_assigned then
  insert into public.kitchen_station_staff(restaurant_id,station_id,user_id,assigned_by)
  values(rid,p_station_id,p_user_id,(select auth.uid())) on conflict(station_id,user_id) do nothing;
 else
  delete from public.kitchen_station_staff where restaurant_id=rid and station_id=p_station_id and user_id=p_user_id;
 end if;
 return jsonb_build_object('ok',true);
end;$function$;

create or replace function public.staff_change_kitchen_item_status(p_order_item_id uuid,p_to_status text)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare rid uuid; oid uuid; sid uuid; role_name text; actor uuid := (select auth.uid());
begin
 if actor is null then raise exception 'Authentication required'; end if;
 if p_to_status not in ('preparing','ready') then raise exception 'Invalid kitchen status'; end if;
 select oi.restaurant_id,oi.order_id,coalesce(koi.station_id,oi.station_id,mi.station_id,mc.station_id),rm.role
 into rid,oid,sid,role_name
 from public.order_items oi join public.orders o on o.id=oi.order_id and o.restaurant_id=oi.restaurant_id
 join public.restaurant_members rm on rm.restaurant_id=oi.restaurant_id and rm.user_id=actor and rm.is_active=true
 left join public.menu_items mi on mi.id=oi.menu_item_id left join public.menu_categories mc on mc.id=mi.category_id
 left join public.kitchen_order_items koi on koi.order_item_id=oi.id where oi.id=p_order_item_id limit 1;
 if rid is null then raise exception 'Order item not found or access denied'; end if;
 if role_name not in ('owner','manager','kitchen') then raise exception 'Kitchen role required'; end if;
 if sid is null or not exists(select 1 from public.kitchen_stations ks where ks.id=sid and ks.restaurant_id=rid and ks.active=true)
 then raise exception 'Dish is not assigned to an active kitchen station'; end if;
 if role_name='kitchen' and exists(select 1 from public.kitchen_station_staff where restaurant_id=rid)
 and not exists(select 1 from public.kitchen_station_staff where restaurant_id=rid and station_id=sid and user_id=actor)
 then raise exception 'This dish belongs to another kitchen station'; end if;
 insert into public.kitchen_order_items(order_id,order_item_id,restaurant_id,station_id,status)
 values(oid,p_order_item_id,rid,sid,'accepted') on conflict(order_item_id,station_id) do nothing;
 update public.kitchen_order_items set status=p_to_status,
  started_at=case when p_to_status='preparing' then coalesce(started_at,now()) else started_at end,
  ready_at=case when p_to_status='ready' then now() else ready_at end,
  completed_by=case when p_to_status='ready' then actor else completed_by end,
  completed_at=case when p_to_status='ready' then now() else completed_at end
 where order_item_id=p_order_item_id and station_id=sid and restaurant_id=rid;
 return jsonb_build_object('ok',true,'station_id',sid,'status',p_to_status);
end;$function$;

create or replace function public.staff_get_kitchen_history(p_station_id uuid,p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare rid uuid; role_name text; actor uuid := (select auth.uid()); result jsonb;
begin
 select rm.restaurant_id,rm.role into rid,role_name from public.restaurant_members rm
 where rm.user_id=actor and rm.is_active=true order by rm.created_at asc limit 1;
 if rid is null or role_name not in ('owner','manager','kitchen') then raise exception 'Kitchen role required'; end if;
 if not exists(select 1 from public.kitchen_stations ks where ks.id=p_station_id and ks.restaurant_id=rid)
 then raise exception 'Invalid kitchen station'; end if;
 if role_name='kitchen' and exists(select 1 from public.kitchen_station_staff where restaurant_id=rid)
 and not exists(select 1 from public.kitchen_station_staff where restaurant_id=rid and station_id=p_station_id and user_id=actor)
 then raise exception 'This station is not assigned to your account'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'order_id',koi.order_id,'order_item_id',koi.order_item_id,'order_no',o.order_no,'table_code',o.table_code,
  'dish_name',oi.name_snapshot,'quantity',oi.quantity,'status',koi.status,'completed_at',koi.completed_at,
  'staff_name',coalesce(p.display_name,'Kitchen staff')) order by koi.completed_at desc),'[]'::jsonb)
 into result
 from (select * from public.kitchen_order_items where restaurant_id=rid and station_id=p_station_id
  and status in ('ready','completed') and completed_at is not null order by completed_at desc
  limit greatest(1,least(coalesce(p_limit,50),100))) koi
 join public.orders o on o.id=koi.order_id join public.order_items oi on oi.id=koi.order_item_id
 left join public.profiles p on p.id=koi.completed_by;
 return result;
end;$function$;

revoke all on function public.staff_list_kitchen_station_assignments() from public,anon;
revoke all on function public.staff_assign_kitchen_station(uuid,uuid,boolean) from public,anon;
revoke all on function public.staff_change_kitchen_item_status(uuid,text) from public,anon;
revoke all on function public.staff_get_kitchen_history(uuid,integer) from public,anon;
grant execute on function public.staff_list_kitchen_station_assignments() to authenticated;
grant execute on function public.staff_assign_kitchen_station(uuid,uuid,boolean) to authenticated;
grant execute on function public.staff_change_kitchen_item_status(uuid,text) to authenticated;
grant execute on function public.staff_get_kitchen_history(uuid,integer) to authenticated;
