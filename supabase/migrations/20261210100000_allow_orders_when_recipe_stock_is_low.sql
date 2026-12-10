-- Never block order preparation because a recipe ingredient is low or out of stock.
-- Consume only the quantity physically available, clamp inventory at zero, and keep
-- the movement ledger accurate so cancellation restores only what was deducted.
create or replace function tapmenu_private.consume_order_recipe_stock(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  order_row public.orders%rowtype;
  ingredient record;
  current_stock numeric;
  deducted_quantity numeric;
  inserted_count integer;
begin
  select * into order_row
  from public.orders
  where id = p_order_id
  for update;

  if order_row.id is null or order_row.status in ('cancelled','rejected','expired') then
    return;
  end if;

  insert into public.inventory_order_consumption(order_id,restaurant_id,status)
  values(order_row.id,order_row.restaurant_id,'consumed')
  on conflict(order_id) do nothing;
  get diagnostics inserted_count = row_count;
  if inserted_count = 0 then return; end if;

  for ingredient in
    select s.inventory_item_id,
           sum(s.quantity_per_item * oi.quantity)::numeric as required_quantity
    from public.order_item_recipe_snapshots s
    join public.order_items oi on oi.id = s.order_item_id
    where s.order_id = order_row.id
      and s.restaurant_id = order_row.restaurant_id
    group by s.inventory_item_id
    order by s.inventory_item_id
  loop
    select ii.stock into current_stock
    from public.inventory_items ii
    where ii.id = ingredient.inventory_item_id
      and ii.restaurant_id = order_row.restaurant_id
      and ii.active = true
    for update;

    -- Deleted/paused recipe ingredients must not prevent the kitchen from working.
    if not found then
      continue;
    end if;

    deducted_quantity := least(greatest(coalesce(current_stock,0),0), ingredient.required_quantity);

    if deducted_quantity > 0 then
      update public.inventory_items
      set stock = greatest(0, stock - deducted_quantity),
          updated_at = now()
      where id = ingredient.inventory_item_id
        and restaurant_id = order_row.restaurant_id;

      insert into public.inventory_movements(
        restaurant_id, inventory_item_id, delta, reason, actor_user_id, order_id, movement_type
      )
      values(
        order_row.restaurant_id,
        ingredient.inventory_item_id,
        -deducted_quantity,
        'Consumed for order #' || order_row.order_no ||
          case when deducted_quantity < ingredient.required_quantity
            then ' (partial: stock shortage)' else '' end,
        (select auth.uid()),
        order_row.id,
        'consumption'
      );
    end if;
    -- inventory_items stock-level trigger sends the existing staff low-stock alert
    -- when stock crosses the configured threshold, including when it reaches zero.
  end loop;
end;
$function$;

revoke all on function tapmenu_private.consume_order_recipe_stock(uuid) from public, anon, authenticated;
