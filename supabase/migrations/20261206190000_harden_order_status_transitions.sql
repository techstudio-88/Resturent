-- Enforce the restaurant order state machine in the database.
-- The waiter-verification RPC is the only path out of pending_confirmation.
create or replace function public.staff_change_order_status(
  p_order_id uuid,
  p_to_status text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_role text;
  v_actor uuid := (select auth.uid());
  v_expected_status text;
begin
  if v_actor is null then
    raise exception 'Authentication required';
  end if;

  if p_to_status not in ('accepted','preparing','ready','served','completed','cancelled') then
    raise exception 'Invalid order status';
  end if;

  select rm.role
    into v_role
  from public.restaurant_members rm
  join public.orders o on o.restaurant_id = rm.restaurant_id
  where o.id = p_order_id
    and rm.user_id = v_actor
    and rm.is_active = true
  limit 1;

  if v_role is null then
    raise exception 'Order not found or access denied';
  end if;

  if v_role not in ('owner','manager','waiter') then
    raise exception 'Kitchen staff must use the station-scoped Kitchen workflow';
  end if;

  select *
    into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found or access denied';
  end if;

  if v_order.status in ('completed','cancelled','rejected','expired') then
    raise exception 'Order is already closed';
  end if;

  if p_to_status = 'cancelled' then
    if v_role not in ('owner','manager') then
      raise exception 'Only management may cancel orders';
    end if;
  else
    -- Never allow this general status RPC to bypass the 120-second
    -- waiter-verification gate.
    if v_order.status = 'pending_confirmation' then
      raise exception 'Order must be verified through the waiter queue first';
    end if;

    v_expected_status := case v_order.status
      when 'placed' then 'accepted'
      when 'new' then 'accepted'
      when 'accepted' then 'preparing'
      when 'preparing' then 'ready'
      when 'ready' then 'served'
      when 'served' then 'completed'
      else null
    end;

    if v_expected_status is null or p_to_status <> v_expected_status then
      raise exception 'Invalid order transition: % to %', v_order.status, p_to_status;
    end if;

    if v_role = 'kitchen' and p_to_status not in ('preparing','ready') then
      raise exception 'Kitchen staff may only prepare and mark dishes ready';
    end if;

    if v_role = 'waiter' and p_to_status not in ('accepted','served','completed') then
      raise exception 'Waiters may verify, serve and complete orders only';
    end if;
  end if;

  update public.orders
  set status = p_to_status,
      updated_at = now()
  where id = v_order.id;

  insert into public.order_status_history(
    order_id, restaurant_id, from_status, to_status, actor_name, note
  )
  values (
    v_order.id,
    v_order.restaurant_id,
    v_order.status,
    p_to_status,
    v_role,
    left(coalesce(p_note,''),200)
  );

  if p_to_status = 'preparing' then
    update public.kitchen_order_items
    set status = 'preparing',
        started_at = coalesce(started_at,now())
    where order_id = v_order.id
      and status in ('placed','accepted');
  elsif p_to_status = 'ready' then
    update public.kitchen_order_items
    set status = 'ready',
        ready_at = now()
    where order_id = v_order.id
      and status in ('placed','accepted','preparing');
  elsif p_to_status = 'completed' then
    update public.kitchen_order_items
    set status = 'completed'
    where order_id = v_order.id
      and status <> 'completed';
  end if;

  return jsonb_build_object('ok',true,'status',p_to_status);
end;
$function$;

revoke all on function public.staff_change_order_status(uuid,text,text) from public, anon;
grant execute on function public.staff_change_order_status(uuid,text,text) to authenticated;


-- Kitchen RPCs may only move station work forward through Preparing -> Ready.
-- Completing/serving an order remains a waiter/management action.
create or replace function public.staff_change_kitchen_status(
  p_order_id uuid,
  p_station_id uuid,
  p_to_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_restaurant_id uuid;
  v_role text;
  v_order_status text;
  v_actor uuid := (select auth.uid());
  v_rows integer;
begin
  if v_actor is null then
    raise exception 'Authentication required';
  end if;

  if p_to_status not in ('preparing','ready') then
    raise exception 'Kitchen may only start preparation or mark items ready';
  end if;

  select o.restaurant_id, rm.role
    into v_restaurant_id, v_role
  from public.orders o
  join public.restaurant_members rm
    on rm.restaurant_id = o.restaurant_id
   and rm.user_id = v_actor
   and rm.is_active = true
  where o.id = p_order_id
  limit 1;

  if v_restaurant_id is null then
    raise exception 'Order not found or access denied';
  end if;

  if v_role not in ('owner','manager','kitchen') then
    raise exception 'Kitchen role required';
  end if;

  select o.status into v_order_status
  from public.orders o
  where o.id = p_order_id
  for update;

  if v_order_status not in ('accepted','preparing') then
    raise exception 'Kitchen work is available only after waiter verification';
  end if;
  if p_to_status = 'ready' and v_order_status <> 'preparing' then
    raise exception 'Start preparation before marking the kitchen ticket ready';
  end if;

  if not exists (
    select 1 from public.kitchen_stations ks
    where ks.id = p_station_id
      and ks.restaurant_id = v_restaurant_id
      and ks.active = true
  ) then
    raise exception 'Invalid kitchen station';
  end if;

  if v_role = 'kitchen'
     and not tapmenu_private.can_read_kitchen_station(v_restaurant_id,p_station_id) then
    raise exception 'This station is not assigned to your account';
  end if;

  if p_to_status = 'preparing' then
    update public.kitchen_order_items
    set status = 'preparing',
        started_at = coalesce(started_at,now())
    where order_id = p_order_id
      and station_id = p_station_id
      and status in ('accepted','placed');
  else
    update public.kitchen_order_items
    set status = 'ready',
        ready_at = now(),
        completed_by = v_actor,
        completed_at = now()
    where order_id = p_order_id
      and station_id = p_station_id
      and status = 'preparing';
  end if;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'No kitchen items are eligible for this transition';
  end if;

  if p_to_status = 'preparing' then
    update public.orders set status = 'preparing', updated_at = now()
    where id = p_order_id and status = 'accepted';
    if found then
      insert into public.order_status_history(order_id,restaurant_id,from_status,to_status,actor_name,note)
      values(p_order_id,v_restaurant_id,'accepted','preparing',v_role,'Kitchen started preparation');
    end if;
  elsif not exists (
    select 1 from public.order_items oi
    where oi.order_id = p_order_id
      and (
        not exists (select 1 from public.kitchen_order_items koi where koi.order_item_id = oi.id)
        or exists (select 1 from public.kitchen_order_items koi where koi.order_item_id = oi.id and koi.status <> 'ready')
      )
  ) then
    update public.orders set status = 'ready', updated_at = now()
    where id = p_order_id and status = 'preparing';
    if found then
      insert into public.order_status_history(order_id,restaurant_id,from_status,to_status,actor_name,note)
      values(p_order_id,v_restaurant_id,'preparing','ready',v_role,'All Kitchen items are ready');
    end if;
  end if;

  return jsonb_build_object('ok',true,'updated_items',v_rows,'status',p_to_status);
end;
$function$;

create or replace function public.staff_change_kitchen_item_status(
  p_order_item_id uuid,
  p_to_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_restaurant_id uuid;
  v_order_id uuid;
  v_station_id uuid;
  v_role text;
  v_order_status text;
  v_actor uuid := (select auth.uid());
  v_rows integer;
begin
  if v_actor is null then
    raise exception 'Authentication required';
  end if;

  if p_to_status not in ('preparing','ready') then
    raise exception 'Invalid kitchen status';
  end if;

  select oi.restaurant_id,
         oi.order_id,
         coalesce(koi.station_id,oi.station_id,mi.station_id,mc.station_id),
         rm.role
    into v_restaurant_id,v_order_id,v_station_id,v_role
  from public.order_items oi
  join public.orders o
    on o.id = oi.order_id
   and o.restaurant_id = oi.restaurant_id
  join public.restaurant_members rm
    on rm.restaurant_id = oi.restaurant_id
   and rm.user_id = v_actor
   and rm.is_active = true
  left join public.menu_items mi on mi.id = oi.menu_item_id
  left join public.menu_categories mc on mc.id = mi.category_id
  left join public.kitchen_order_items koi on koi.order_item_id = oi.id
  where oi.id = p_order_item_id
  limit 1;

  if v_restaurant_id is null then
    raise exception 'Order item not found or access denied';
  end if;

  if v_role not in ('owner','manager','kitchen') then
    raise exception 'Kitchen role required';
  end if;

  select o.status into v_order_status
  from public.orders o
  where o.id = v_order_id
  for update;

  if v_order_status not in ('accepted','preparing') then
    raise exception 'Kitchen work is available only after waiter verification';
  end if;
  if p_to_status = 'ready' and v_order_status <> 'preparing' then
    raise exception 'Start preparation before marking the dish ready';
  end if;

  if v_station_id is null or not exists (
    select 1 from public.kitchen_stations ks
    where ks.id = v_station_id
      and ks.restaurant_id = v_restaurant_id
      and ks.active = true
  ) then
    raise exception 'Dish is not assigned to an active kitchen station';
  end if;

  if v_role = 'kitchen'
     and exists (select 1 from public.kitchen_station_staff where restaurant_id = v_restaurant_id)
     and not exists (
       select 1 from public.kitchen_station_staff
       where restaurant_id = v_restaurant_id
         and station_id = v_station_id
         and user_id = v_actor
     ) then
    raise exception 'This dish belongs to another kitchen station';
  end if;

  insert into public.kitchen_order_items(
    order_id,order_item_id,restaurant_id,station_id,status
  )
  values(v_order_id,p_order_item_id,v_restaurant_id,v_station_id,'accepted')
  on conflict(order_item_id,station_id) do nothing;

  if p_to_status = 'preparing' then
    update public.kitchen_order_items
    set status = 'preparing',
        started_at = coalesce(started_at,now())
    where order_item_id = p_order_item_id
      and station_id = v_station_id
      and restaurant_id = v_restaurant_id
      and status in ('accepted','placed');
  else
    update public.kitchen_order_items
    set status = 'ready',
        ready_at = now(),
        completed_by = v_actor,
        completed_at = now()
    where order_item_id = p_order_item_id
      and station_id = v_station_id
      and restaurant_id = v_restaurant_id
      and status = 'preparing';
  end if;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Dish is not in the required previous stage';
  end if;

  if p_to_status = 'preparing' then
    update public.orders set status = 'preparing', updated_at = now()
    where id = v_order_id and status = 'accepted';
    if found then
      insert into public.order_status_history(order_id,restaurant_id,from_status,to_status,actor_name,note)
      values(v_order_id,v_restaurant_id,'accepted','preparing',v_role,'Kitchen started dish preparation');
    end if;
  elsif not exists (
    select 1 from public.order_items oi
    where oi.order_id = v_order_id
      and (
        not exists (select 1 from public.kitchen_order_items koi where koi.order_item_id = oi.id)
        or exists (select 1 from public.kitchen_order_items koi where koi.order_item_id = oi.id and koi.status <> 'ready')
      )
  ) then
    update public.orders set status = 'ready', updated_at = now()
    where id = v_order_id and status = 'preparing';
    if found then
      insert into public.order_status_history(order_id,restaurant_id,from_status,to_status,actor_name,note)
      values(v_order_id,v_restaurant_id,'preparing','ready',v_role,'All Kitchen dishes are ready');
    end if;
  end if;

  return jsonb_build_object('ok',true,'station_id',v_station_id,'status',p_to_status);
end;
$function$;

revoke all on function public.staff_change_kitchen_status(uuid,uuid,text) from public, anon;
grant execute on function public.staff_change_kitchen_status(uuid,uuid,text) to authenticated;
revoke all on function public.staff_change_kitchen_item_status(uuid,text) from public, anon;
grant execute on function public.staff_change_kitchen_item_status(uuid,text) to authenticated;
