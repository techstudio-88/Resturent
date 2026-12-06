-- Guest notifications are intentionally disabled. Staff roles only receive operational alerts.
-- Customer order confirmation is required before any KOT is released to the kitchen.

alter table public.orders
  add column if not exists confirmation_expires_at timestamptz,
  add column if not exists confirmed_at timestamptz,
  add column if not exists confirmed_by uuid references auth.users(id) on delete set null;

alter table public.order_items
  add column if not exists prep_minutes_snapshot integer not null default 15;

alter table public.order_items
  drop constraint if exists order_items_prep_minutes_snapshot_check;
alter table public.order_items
  add constraint order_items_prep_minutes_snapshot_check
  check (prep_minutes_snapshot between 1 and 240);

alter table public.orders
  drop constraint if exists orders_status_check;
alter table public.orders
  add constraint orders_status_check
  check (status = any (array[
    'pending_confirmation','placed','accepted','preparing','ready','served',
    'completed','cancelled','rejected','expired'
  ]::text[]));

create index if not exists orders_pending_confirmation_expiry_idx
  on public.orders (restaurant_id, confirmation_expires_at)
  where status = 'pending_confirmation';

-- Patch the existing canonical guest-order implementation without replacing its
-- item validation, pricing, coupon, inventory, or idempotency logic.
do $migration$
declare
  v_definition text;
  v_old text;
begin
  v_definition := pg_get_functiondef(
    'public.place_guest_order(text,text,jsonb,text,text,text,text)'::regprocedure
  );

  v_old := 'values(r.id,''owner'',''new_order''';
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected new-order notification target was not found; refusing unsafe migration';
  end if;
  v_definition := replace(v_definition, v_old, 'values(r.id,''staff'',''new_order''');

  v_old := 'v_status:=case when coalesce(s.auto_accept,false) then ''accepted'' else ''placed'' end;';
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected guest-order status assignment was not found; refusing unsafe migration';
  end if;
  v_definition := replace(v_definition, v_old, 'v_status:=''pending_confirmation'';');

  v_old := 'payment_method,payment_status,table_code,language,notes)';
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected guest-order insert columns were not found; refusing unsafe migration';
  end if;
  v_definition := replace(v_definition, v_old,
    'payment_method,payment_status,table_code,language,notes,confirmation_expires_at)');

  v_old := 'v_table_code,left(coalesce(p_language,''en''),12),left(coalesce(p_notes,''''),1000))';
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected guest-order insert values were not found; refusing unsafe migration';
  end if;
  v_definition := replace(v_definition, v_old,
    'v_table_code,left(coalesce(p_language,''en''),12),left(coalesce(p_notes,''''),1000),now()+interval ''120 seconds'')');

  v_old := 'station_id,station_name)';
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected order-item snapshot columns were not found; refusing unsafe migration';
  end if;
  v_definition := replace(v_definition, v_old, 'station_id,station_name,prep_minutes_snapshot)');

  v_old := 'v_station_id,coalesce(v_station_name,''''))';
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected order-item snapshot values were not found; refusing unsafe migration';
  end if;
  v_definition := replace(v_definition, v_old,
    'v_station_id,coalesce(v_station_name,''''),greatest(1,least(coalesce(v_item.prep_minutes,15),240)))');

  v_old := '''status'',v_status);';
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected guest-order response was not found; refusing unsafe migration';
  end if;
  v_definition := replace(v_definition, v_old,
    '''status'',v_status,''confirmation_expires_at'',now()+interval ''120 seconds'');');

  execute v_definition;
end
$migration$;

-- Preserve the existing coupon-aware wrapper and include the confirmation expiry
-- in both the idempotent and newly-created order responses.
do $migration$
declare
  v_definition text;
  v_old text;
begin
  v_definition := pg_get_functiondef(
    'public.place_guest_order(text,text,jsonb,text,text,text,text,text)'::regprocedure
  );

  v_old := '''status'',''existing'',''coupon_code'',o.coupon_code';
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected coupon-aware existing-order response was not found';
  end if;
  v_definition := replace(v_definition, v_old,
    '''status'',o.status,''confirmation_expires_at'',o.confirmation_expires_at,''coupon_code'',o.coupon_code');

  v_old := '''status'',o.status,''coupon_code'',case';
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected coupon-aware order response was not found';
  end if;
  v_definition := replace(v_definition, v_old,
    '''status'',o.status,''confirmation_expires_at'',o.confirmation_expires_at,''coupon_code'',case');

  execute v_definition;
end
$migration$;

create or replace function public.staff_confirm_guest_order(
  p_order_id uuid,
  p_accept boolean,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_role text;
  v_next_status text;
  v_note text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  select o.* into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then raise exception 'Order not found'; end if;

  select rm.role into v_role
  from public.restaurant_members rm
  where rm.restaurant_id = v_order.restaurant_id
    and rm.user_id = (select auth.uid())
    and rm.is_active = true
  limit 1;

  if coalesce(v_role,'') not in ('owner','manager','waiter') then
    raise exception 'Waiter, manager or owner access required';
  end if;

  if v_order.status <> 'pending_confirmation' then
    return jsonb_build_object('ok',true,'status',v_order.status,'already_processed',true);
  end if;

  if v_order.confirmation_expires_at is not null and v_order.confirmation_expires_at <= now() then
    v_next_status := 'expired';
    v_note := 'Customer confirmation window expired before staff verification';
  elsif p_accept then
    v_next_status := 'accepted';
    v_note := 'Order verified by restaurant staff';
  else
    v_next_status := 'rejected';
    v_note := left(coalesce(nullif(trim(p_reason),''),'Staff could not verify this order'),300);
  end if;

  update public.orders
  set status = v_next_status,
      confirmed_at = case when v_next_status = 'accepted' then now() else confirmed_at end,
      confirmed_by = case when v_next_status = 'accepted' then (select auth.uid()) else confirmed_by end,
      updated_at = now()
  where id = p_order_id;

  if v_next_status = 'accepted' then
    update public.kitchen_order_items
    set status = 'accepted'
    where order_id = p_order_id and status = 'pending_confirmation';
  end if;

  insert into public.order_status_history(order_id,restaurant_id,from_status,to_status,actor_name,note)
  values(
    v_order.id,v_order.restaurant_id,v_order.status,v_next_status,
    v_role,
    v_note
  );

  return jsonb_build_object('ok',true,'status',v_next_status,'order_id',p_order_id);
end;
$function$;

create or replace function public.staff_expire_pending_guest_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer;
begin
  if not exists (
    select 1 from public.restaurant_members rm
    where rm.user_id=(select auth.uid()) and rm.is_active
      and rm.role in ('owner','manager','waiter')
  ) then
    raise exception 'Restaurant staff access required';
  end if;

  with expired as (
    update public.orders o
    set status='expired',updated_at=now()
    where o.status='pending_confirmation'
      and o.confirmation_expires_at <= now()
      and exists (
        select 1 from public.restaurant_members rm
        where rm.restaurant_id=o.restaurant_id and rm.user_id=(select auth.uid())
          and rm.is_active and rm.role in ('owner','manager','waiter')
      )
    returning o.id,o.restaurant_id,o.order_no
  )
  insert into public.order_status_history(order_id,restaurant_id,from_status,to_status,actor_name,note)
  select id,restaurant_id,'pending_confirmation','expired','system',
    'Customer confirmation window expired before staff verification'
  from expired;

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

revoke all on function public.staff_confirm_guest_order(uuid,boolean,text) from public, anon;
revoke all on function public.staff_expire_pending_guest_orders() from public, anon;
grant execute on function public.staff_confirm_guest_order(uuid,boolean,text) to authenticated;
grant execute on function public.staff_expire_pending_guest_orders() to authenticated;

-- Customer push registration and stored device endpoints are disabled.
revoke all on function public.register_guest_order_push(text,text,text,text,text) from public, anon, authenticated;
delete from public.guest_push_subscriptions;
delete from public.notifications where target_type = 'guest';

-- Keep order lifecycle alerts strictly staff-side. Customers use the order page
-- to view status and do not receive in-app or system notifications.
create or replace function tapmenu_private.notify_order_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_title text;
  v_body text;
  v_type text;
begin
  if new.status is distinct from old.status then
    v_type := 'order_' || new.status;
    v_title := case new.status
      when 'accepted' then 'Order accepted'
      when 'preparing' then 'Kitchen started preparing'
      when 'ready' then 'Order ready'
      when 'served' then 'Order served'
      when 'completed' then 'Order completed'
      when 'cancelled' then 'Order cancelled'
      when 'rejected' then 'Order request not accepted'
      when 'expired' then 'Order request expired'
      else 'Order status updated'
    end;
    v_body := 'Order #' || new.order_no || ' is now ' || replace(new.status,'_',' ') || '.';
    insert into public.notifications(restaurant_id,target_type,type,title,body,order_id)
    values(new.restaurant_id,'staff',v_type,v_title,v_body,new.id);
  end if;

  if new.payment_status is distinct from old.payment_status and new.payment_status='paid' then
    insert into public.notifications(restaurant_id,target_type,type,title,body,order_id)
    values(new.restaurant_id,'staff','payment_received','Payment received',
      'Payment for order #'||new.order_no||' has been marked as paid.',new.id);
  end if;
  return new;
end;
$function$;


-- Service-request changes are staff-only as well; guests can view progress on
-- the table page but receive no in-app, browser, or push notifications.
create or replace function tapmenu_private.notify_assistance_request_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_message text;
begin
  if new.status is distinct from old.status then
    v_message := 'Table ' || new.table_code || ' service request (' || new.kind || ') is now ' || replace(new.status, '_', ' ') || '.';
    insert into public.notifications(restaurant_id,target_type,type,title,body)
    values(new.restaurant_id,'staff','service_request_update','Service request updated',v_message);
  end if;
  return new;
end;
$function$;


-- Expose order status and confirmation timing to the guest's private tracking
-- page so it can refresh in-page without sending notifications.
do $migration$
declare
  v_definition text;
  v_old text;
begin
  v_definition := pg_get_functiondef('public.get_guest_order_status(text)'::regprocedure);
  v_old := '''notes'',o.notes,''created_at'',o.created_at';
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected guest tracking response was not found; refusing unsafe migration';
  end if;
  v_definition := replace(v_definition, v_old,
    '''notes'',o.notes,''confirmation_expires_at'',o.confirmation_expires_at,''confirmed_at'',o.confirmed_at,''created_at'',o.created_at');
  execute v_definition;
end
$migration$;
