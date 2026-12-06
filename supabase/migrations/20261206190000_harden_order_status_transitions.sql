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

  if v_role not in ('owner','manager','waiter','kitchen') then
    raise exception 'This staff role cannot change order status';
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
