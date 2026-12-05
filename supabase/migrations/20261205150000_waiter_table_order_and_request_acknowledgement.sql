create or replace function public.staff_place_table_order(
  p_table_code text,
  p_items jsonb,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_restaurant public.restaurants%rowtype;
  v_role text;
  v_client_key text;
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Add at least one menu item';
  end if;
  select r.* into v_restaurant
  from public.restaurants r
  join public.restaurant_members rm on rm.restaurant_id = r.id
  where rm.user_id = (select auth.uid())
    and rm.is_active = true
    and rm.role in ('owner','manager','waiter')
    and r.status = 'active'
    and exists (
      select 1 from public.tables t
      where t.restaurant_id = r.id and t.code = upper(trim(coalesce(p_table_code,''))) and t.active = true
    )
  limit 1;
  if v_restaurant.id is null then raise exception 'Active table not found or access denied'; end if;
  select rm.role into v_role from public.restaurant_members rm
  where rm.restaurant_id = v_restaurant.id and rm.user_id = (select auth.uid()) and rm.is_active = true;
  v_client_key := 'staff-' || replace(gen_random_uuid()::text,'-','');
  v_result := public.place_guest_order(
    v_restaurant.slug, v_client_key, p_items, 'cash',
    upper(trim(p_table_code)), 'en', left(coalesce(p_notes,''),1000)
  );
  update public.order_status_history
  set actor_name = 'waiter', note = 'Order taken by waiter for table ' || upper(trim(p_table_code))
  where order_id = (v_result->>'order_id')::uuid
    and actor_name = 'guest'
    and note = 'Guest order submitted';
  return v_result || jsonb_build_object('created_by_role',v_role,'table_code',upper(trim(p_table_code)));
end;
$function$;

create or replace function public.staff_set_assistance_request_status(
  p_request_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_request public.assistance_requests%rowtype;
  v_role text;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  if p_status not in ('open','in_progress','resolved') then raise exception 'Invalid request status'; end if;
  select ar.* into v_request
  from public.assistance_requests ar
  join public.restaurant_members rm on rm.restaurant_id = ar.restaurant_id
  where ar.id = p_request_id
    and rm.user_id = (select auth.uid())
    and rm.is_active = true
    and rm.role in ('owner','manager','waiter')
  for update of ar;
  if v_request.id is null then raise exception 'Request not found or access denied'; end if;
  update public.assistance_requests
  set status = p_status,
      resolved_at = case when p_status = 'resolved' then now() else null end
  where id = p_request_id
  returning * into v_request;
  return jsonb_build_object('ok',true,'request_id',v_request.id,'status',v_request.status);
end;
$function$;

revoke all on function public.staff_place_table_order(text,jsonb,text) from public, anon;
grant execute on function public.staff_place_table_order(text,jsonb,text) to authenticated;
revoke all on function public.staff_set_assistance_request_status(uuid,text) from public, anon;
grant execute on function public.staff_set_assistance_request_status(uuid,text) to authenticated;
