-- Save a menu item's ingredient recipe atomically and enforce tenant boundaries.
create or replace function tapmenu_private.staff_save_menu_recipe(
  p_menu_item_id uuid,
  p_ingredients jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  item_row public.menu_items%rowtype;
  ingredient jsonb;
  inventory_id uuid;
  amount numeric;
  seen uuid[] := array[]::uuid[];
  result jsonb;
begin
  select * into item_row from public.menu_items where id = p_menu_item_id for update;
  if item_row.id is null then raise exception 'Menu item not found'; end if;
  if not exists (select 1 from public.restaurant_members rm where rm.restaurant_id=item_row.restaurant_id and rm.user_id=(select auth.uid()) and rm.is_active=true and rm.role in ('owner','manager')) then
    raise exception 'Only owners and managers can edit recipe quantities';
  end if;
  if p_ingredients is null or jsonb_typeof(p_ingredients) <> 'array' or jsonb_array_length(p_ingredients) > 100 then
    raise exception 'Recipe must be a list of up to 100 ingredients';
  end if;
  for ingredient in select value from jsonb_array_elements(p_ingredients) loop
    begin inventory_id := (ingredient->>'inventory_item_id')::uuid; amount := (ingredient->>'quantity_per_item')::numeric;
    exception when others then raise exception 'Each ingredient needs a valid stock item and quantity'; end;
    if amount is null or amount <= 0 or amount > 1000000 then raise exception 'Ingredient quantities must be greater than zero'; end if;
    if inventory_id = any(seen) then raise exception 'A stock item can only appear once in a recipe'; end if;
    if not exists (select 1 from public.inventory_items ii where ii.id=inventory_id and ii.restaurant_id=item_row.restaurant_id and ii.active=true) then
      raise exception 'Recipe ingredients must be active stock items in this restaurant';
    end if;
    seen := array_append(seen, inventory_id);
  end loop;
  delete from public.menu_item_recipes where menu_item_id=p_menu_item_id and restaurant_id=item_row.restaurant_id;
  insert into public.menu_item_recipes(restaurant_id,menu_item_id,inventory_item_id,quantity_per_item)
  select item_row.restaurant_id,p_menu_item_id,(x->>'inventory_item_id')::uuid,(x->>'quantity_per_item')::numeric from jsonb_array_elements(p_ingredients) x;
  select coalesce(jsonb_agg(jsonb_build_object('inventory_item_id',r.inventory_item_id,'quantity_per_item',r.quantity_per_item) order by i.name),'[]'::jsonb)
  into result from public.menu_item_recipes r join public.inventory_items i on i.id=r.inventory_item_id where r.menu_item_id=p_menu_item_id and r.restaurant_id=item_row.restaurant_id;
  return result;
end;
$function$;
create or replace function public.staff_save_menu_recipe(p_menu_item_id uuid,p_ingredients jsonb) returns jsonb
language sql security invoker set search_path = '' as $function$
  select tapmenu_private.staff_save_menu_recipe(p_menu_item_id,p_ingredients);
$function$;
revoke all on function public.staff_save_menu_recipe(uuid,jsonb) from public,anon;
revoke all on function tapmenu_private.staff_save_menu_recipe(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.staff_save_menu_recipe(uuid,jsonb) to authenticated;
grant execute on function tapmenu_private.staff_save_menu_recipe(uuid,jsonb) to authenticated;
