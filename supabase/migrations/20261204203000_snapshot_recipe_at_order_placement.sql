-- Freeze recipe quantities at order placement so later menu edits cannot alter stock consumption.
create table if not exists public.order_item_recipe_snapshots (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  quantity_per_item numeric not null check (quantity_per_item > 0),
  created_at timestamptz not null default now(),
  unique(order_item_id, inventory_item_id)
);
create index if not exists order_item_recipe_snapshots_order_idx
  on public.order_item_recipe_snapshots(order_id, inventory_item_id);
alter table public.order_item_recipe_snapshots enable row level security;
revoke all on table public.order_item_recipe_snapshots from public, anon, authenticated;

create or replace function tapmenu_private.snapshot_order_item_recipe()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if new.menu_item_id is not null then
    insert into public.order_item_recipe_snapshots(
      restaurant_id,order_id,order_item_id,inventory_item_id,quantity_per_item
    )
    select new.restaurant_id,new.order_id,new.id,r.inventory_item_id,r.quantity_per_item
    from public.menu_item_recipes r
    where r.menu_item_id=new.menu_item_id and r.restaurant_id=new.restaurant_id;
  end if;
  return new;
end;
$function$;
drop trigger if exists snapshot_recipe_on_order_item_insert on public.order_items;
create trigger snapshot_recipe_on_order_item_insert
after insert on public.order_items
for each row execute function tapmenu_private.snapshot_order_item_recipe();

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
    select s.inventory_item_id,sum(s.quantity_per_item*oi.quantity)::numeric as required_quantity
    from public.order_item_recipe_snapshots s
    join public.order_items oi on oi.id=s.order_item_id
    where s.order_id=order_row.id and s.restaurant_id=order_row.restaurant_id
    group by s.inventory_item_id order by s.inventory_item_id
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
    insert into public.inventory_movements(
      restaurant_id,inventory_item_id,delta,reason,actor_user_id,order_id,movement_type
    ) values(order_row.restaurant_id,ingredient.inventory_item_id,-ingredient.required_quantity,
      'Consumed for order #'||order_row.order_no,(select auth.uid()),order_row.id,'consumption');
  end loop;
end;
$function$;
revoke all on function tapmenu_private.snapshot_order_item_recipe() from public,anon,authenticated;
revoke all on function tapmenu_private.consume_order_recipe_stock(uuid) from public,anon,authenticated;
