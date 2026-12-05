-- Notify owners and managers when inventory crosses configured stock thresholds.
create or replace function tapmenu_private.notify_inventory_stock_levels()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text;
begin
  if tg_op = 'INSERT' then
    if new.active and new.stock <= new.low_stock_at then
      v_body := 'Only ' || to_char(new.stock, 'FM999999990.##') || ' ' || new.unit || ' remain. Restock when possible.';
      insert into public.notifications(restaurant_id,target_type,type,title,body)
      values(new.restaurant_id,'staff','stock_low','Low stock: ' || new.name,v_body);
    end if;
    return new;
  end if;

  if new.active and new.stock <= new.low_stock_at
     and (not old.active or old.stock > old.low_stock_at or new.low_stock_at is distinct from old.low_stock_at) then
    v_body := 'Only ' || to_char(new.stock, 'FM999999990.##') || ' ' || new.unit || ' remain. Restock when possible.';
    insert into public.notifications(restaurant_id,target_type,type,title,body)
    values(new.restaurant_id,'staff','stock_low','Low stock: ' || new.name,v_body);
  elsif old.active and old.stock <= old.low_stock_at and new.active and new.stock > new.low_stock_at then
    v_body := new.name || ' is back above its low-stock threshold (' || to_char(new.stock, 'FM999999990.##') || ' ' || new.unit || ').';
    insert into public.notifications(restaurant_id,target_type,type,title,body)
    values(new.restaurant_id,'staff','stock_restocked','Stock replenished: ' || new.name,v_body);
  end if;
  return new;
end;
$$;
drop trigger if exists inventory_items_notify_stock_levels on public.inventory_items;
create trigger inventory_items_notify_stock_levels
after insert or update of stock,low_stock_at,active on public.inventory_items
for each row execute function tapmenu_private.notify_inventory_stock_levels();
