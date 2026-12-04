create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  delta numeric not null check (delta <> 0),
  reason text not null default 'Manual adjustment',
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists inventory_movements_restaurant_created_idx
  on public.inventory_movements(restaurant_id,created_at desc);
alter table public.inventory_movements enable row level security;
revoke all on table public.inventory_movements from public,anon,authenticated;
grant select on table public.inventory_movements to authenticated;
drop policy if exists inventory_movements_read_managers on public.inventory_movements;
create policy inventory_movements_read_managers on public.inventory_movements
for select to authenticated
using (
  exists(select 1 from public.restaurant_members rm
    where rm.restaurant_id=inventory_movements.restaurant_id
      and rm.user_id=(select auth.uid()) and rm.is_active=true
      and rm.role in ('owner','manager'))
);
create or replace function tapmenu_private.staff_adjust_inventory(p_item_id uuid,p_delta numeric,p_reason text default 'Manual adjustment')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_item public.inventory_items%rowtype;
  updated_item public.inventory_items%rowtype;
  clean_reason text := left(trim(coalesce(p_reason,'Manual adjustment')),120);
begin
  select * into current_item from public.inventory_items where id=p_item_id for update;
  if current_item.id is null then raise exception 'Inventory item not found'; end if;
  if not exists(select 1 from public.restaurant_members rm
    where rm.restaurant_id=current_item.restaurant_id and rm.user_id=(select auth.uid())
      and rm.is_active=true and rm.role in ('owner','manager')) then
    raise exception 'Only owners and managers can adjust stock';
  end if;
  if p_delta is null or p_delta=0 or abs(p_delta)>1000000 then raise exception 'Enter a valid stock adjustment'; end if;
  if current_item.stock+p_delta<0 then raise exception 'Stock cannot be reduced below zero'; end if;
  update public.inventory_items set stock=stock+p_delta,updated_at=now()
    where id=p_item_id returning * into updated_item;
  insert into public.inventory_movements(restaurant_id,inventory_item_id,delta,reason,actor_user_id)
    values(current_item.restaurant_id,p_item_id,p_delta,coalesce(nullif(clean_reason,''),'Manual adjustment'),(select auth.uid()));
  return to_jsonb(updated_item);
end;
$$;
revoke all on function tapmenu_private.staff_adjust_inventory(uuid,numeric,text) from public,anon;
grant execute on function tapmenu_private.staff_adjust_inventory(uuid,numeric,text) to authenticated;
create or replace function public.staff_adjust_inventory(p_item_id uuid,p_delta numeric,p_reason text default 'Manual adjustment')
returns jsonb language sql security invoker set search_path = '' as $$
  select tapmenu_private.staff_adjust_inventory(p_item_id,p_delta,p_reason);
$$;
revoke all on function public.staff_adjust_inventory(uuid,numeric,text) from public,anon;
grant execute on function public.staff_adjust_inventory(uuid,numeric,text) to authenticated;
create or replace function tapmenu_private.get_inventory_movements(p_restaurant_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not exists(select 1 from public.restaurant_members rm where rm.restaurant_id=p_restaurant_id
    and rm.user_id=(select auth.uid()) and rm.is_active=true and rm.role in ('owner','manager')) then
    raise exception 'Only owners and managers can view stock history';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',m.id,'item_name',i.name,'unit',i.unit,'delta',m.delta,'reason',m.reason,
    'actor',coalesce(nullif(p.display_name,''),u.email),'created_at',m.created_at
  ) order by m.created_at desc),'[]'::jsonb)
  into result
  from (select * from public.inventory_movements where restaurant_id=p_restaurant_id order by created_at desc limit 50) m
  join public.inventory_items i on i.id=m.inventory_item_id
  left join public.profiles p on p.id=m.actor_user_id
  left join auth.users u on u.id=m.actor_user_id;
  return result;
end;
$$;
revoke all on function tapmenu_private.get_inventory_movements(uuid) from public,anon;
grant execute on function tapmenu_private.get_inventory_movements(uuid) to authenticated;
create or replace function public.get_inventory_movements(p_restaurant_id uuid)
returns jsonb language sql security invoker stable set search_path = '' as $$
  select tapmenu_private.get_inventory_movements(p_restaurant_id);
$$;
revoke all on function public.get_inventory_movements(uuid) from public,anon;
grant execute on function public.get_inventory_movements(uuid) to authenticated;
