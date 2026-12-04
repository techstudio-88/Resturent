-- Enforce tenant suspension at the database boundary for every new order.
-- This protects guest QR ordering and POS inserts even if a client bypasses the UI.
create or replace function tapmenu_private.guard_active_restaurant_order_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare tenant_status text;
begin
  select r.status into tenant_status
  from public.restaurants r
  where r.id=new.restaurant_id
  for share;

  if not found then
    raise exception 'Restaurant workspace not found.';
  end if;
  if tenant_status is distinct from 'active' then
    raise exception 'This restaurant workspace is suspended or inactive. New orders are disabled.';
  end if;
  return new;
end;
$$;

revoke all on function tapmenu_private.guard_active_restaurant_order_insert() from public,anon,authenticated;

drop trigger if exists orders_require_active_restaurant on public.orders;
create trigger orders_require_active_restaurant
before insert on public.orders
for each row
execute function tapmenu_private.guard_active_restaurant_order_insert();
