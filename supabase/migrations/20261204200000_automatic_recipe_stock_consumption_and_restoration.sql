-- Atomically consume recipe ingredients when the first kitchen station starts an order.
-- Restore those exact quantities if the order is cancelled after consumption.
alter table public.inventory_movements
  add column if not exists order_id uuid references public.orders(id) on delete cascade,
  add column if not exists movement_type text not null default 'manual'
    check (movement_type in ('manual','consumption','restoration'));
create index if not exists inventory_movements_order_idx
  on public.inventory_movements(order_id, movement_type) where order_id is not null;
create unique index if not exists inventory_movements_order_item_type_uidx
  on public.inventory_movements(order_id, inventory_item_id, movement_type) where order_id is not null;
create table if not exists public.inventory_order_consumption (
  order_id uuid primary key references public.orders(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  status text not null default 'consumed' check (status in ('consumed','restored')),
  processed_at timestamptz not null default now()
);
alter table public.inventory_order_consumption enable row level security;
revoke all on table public.inventory_order_consumption from public, anon, authenticated;
create or replace function tapmenu_private.consume_order_recipe_stock(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare order_row public.orders%rowtype; ingredient record; current_stock numeric; inserted_count integer;
begin
  select * into order_row from public.orders where id=p_order_id for update;
  if order_row.id is null or order_row.status in ('cancelled','rejected') then return; end if;
  insert into public.inventory_order_consumption(order_id,restaurant_id,status)
    values(order_row.id,order_row.restaurant_id,'consumed') on conflict(order_id) do nothing;
  get diagnostics inserted_count = row_count;
  if inserted_count=0 then return; end if;
  for ingredient in
    select r.inventory_item_id,sum(r.quantity_per_item*oi.quantity)::numeric as required_quantity
    from public.order_items oi join public.menu_item_recipes r
      on r.menu_item_id=oi.menu_item_id and r.restaurant_id=oi.restaurant_id
    where oi.order_id=order_row.id and oi.restaurant_id=order_row.restaurant_id
    group by r.inventory_item_id order by r.inventory_item_id
  loop
    select ii.stock into current_stock from public.inventory_items ii
      where ii.id=ingredient.inventory_item_id and ii.restaurant_id=order_row.restaurant_id and ii.active=true for update;
    if not found then raise exception 'A recipe ingredient is no longer active. Order cannot start.'; end if;
    if current_stock<ingredient.required_quantity then
      raise exception 'Insufficient stock for ingredient %. Required %, available %.',
        ingredient.inventory_item_id,ingredient.required_quantity,current_stock;
    end if;
    update public.inventory_items set stock=stock-ingredient.required_quantity,updated_at=now()
      where id=ingredient.inventory_item_id and restaurant_id=order_row.restaurant_id;
    insert into public.inventory_movements(restaurant_id,inventory_item_id,delta,reason,actor_user_id,order_id,movement_type)
      values(order_row.restaurant_id,ingredient.inventory_item_id,-ingredient.required_quantity,
        'Consumed for order #'||order_row.order_no,(select auth.uid()),order_row.id,'consumption');
  end loop;
end;
$function$;
create or replace function tapmenu_private.restore_order_recipe_stock(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare order_row public.orders%rowtype; consumed record; marker_status text;
begin
  select * into order_row from public.orders where id=p_order_id for update;
  if order_row.id is null then return; end if;
  select status into marker_status from public.inventory_order_consumption where order_id=order_row.id for update;
  if marker_status is distinct from 'consumed' then return; end if;
  for consumed in
    select inventory_item_id,sum(-delta)::numeric as restore_quantity
    from public.inventory_movements where order_id=order_row.id and movement_type='consumption'
    group by inventory_item_id order by inventory_item_id
  loop
    update public.inventory_items set stock=stock+consumed.restore_quantity,updated_at=now()
      where id=consumed.inventory_item_id and restaurant_id=order_row.restaurant_id;
    insert into public.inventory_movements(restaurant_id,inventory_item_id,delta,reason,actor_user_id,order_id,movement_type)
      values(order_row.restaurant_id,consumed.inventory_item_id,consumed.restore_quantity,
        'Restored after cancellation of order #'||order_row.order_no,(select auth.uid()),order_row.id,'restoration');
  end loop;
  update public.inventory_order_consumption set status='restored',processed_at=now()
    where order_id=order_row.id and status='consumed';
end;
$function$;
create or replace function tapmenu_private.on_kitchen_item_start_consume_stock()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if new.status='preparing' and old.status is distinct from 'preparing' then
    perform tapmenu_private.consume_order_recipe_stock(new.order_id);
  end if;
  return new;
end;
$function$;
create or replace function tapmenu_private.on_order_cancel_restore_stock()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if new.status='cancelled' and old.status is distinct from 'cancelled' then
    perform tapmenu_private.restore_order_recipe_stock(new.id);
  end if;
  return new;
end;
$function$;
drop trigger if exists kitchen_item_start_consumes_recipe_stock on public.kitchen_order_items;
create trigger kitchen_item_start_consumes_recipe_stock after update of status on public.kitchen_order_items
for each row execute function tapmenu_private.on_kitchen_item_start_consume_stock();
drop trigger if exists order_cancel_restores_recipe_stock on public.orders;
create trigger order_cancel_restores_recipe_stock after update of status on public.orders
for each row execute function tapmenu_private.on_order_cancel_restore_stock();
revoke all on function tapmenu_private.consume_order_recipe_stock(uuid) from public,anon,authenticated;
revoke all on function tapmenu_private.restore_order_recipe_stock(uuid) from public,anon,authenticated;
revoke all on function tapmenu_private.on_kitchen_item_start_consume_stock() from public,anon,authenticated;
revoke all on function tapmenu_private.on_order_cancel_restore_stock() from public,anon,authenticated;
