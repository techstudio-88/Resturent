create or replace function tapmenu_private.get_inventory_movements(p_restaurant_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare result jsonb;
begin
  if not exists(select 1 from public.restaurant_members rm where rm.restaurant_id=p_restaurant_id
    and rm.user_id=(select auth.uid()) and rm.is_active=true and rm.role in ('owner','manager')) then
    raise exception 'Only owners and managers can view stock history';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',m.id,'item_name',i.name,'unit',i.unit,'delta',m.delta,'reason',m.reason,
    'actor',coalesce(nullif(p.display_name,''),u.email),'created_at',m.created_at,
    'movement_type',m.movement_type,'order_no',o.order_no
  ) order by m.created_at desc),'[]'::jsonb)
  into result
  from (select * from public.inventory_movements where restaurant_id=p_restaurant_id order by created_at desc limit 50) m
  join public.inventory_items i on i.id=m.inventory_item_id
  left join public.profiles p on p.id=m.actor_user_id
  left join auth.users u on u.id=m.actor_user_id
  left join public.orders o on o.id=m.order_id;
  return result;
end;
$function$;
revoke all on function tapmenu_private.get_inventory_movements(uuid) from public,anon,authenticated;
grant execute on function tapmenu_private.get_inventory_movements(uuid) to authenticated;
create or replace function public.get_inventory_movements(p_restaurant_id uuid)
returns jsonb language sql security invoker stable set search_path = '' as $function$
  select tapmenu_private.get_inventory_movements(p_restaurant_id);
$function$;
revoke all on function public.get_inventory_movements(uuid) from public,anon;
grant execute on function public.get_inventory_movements(uuid) to authenticated;
