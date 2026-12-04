-- Audited platform-admin control for suspending and restoring restaurant tenants.
create or replace function tapmenu_private.platform_set_restaurant_status(
  p_restaurant_id uuid,
  p_status text,
  p_admin_note text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_status text;
  clean_note text := left(trim(coalesce(p_admin_note,'')),500);
begin
  if not tapmenu_private.is_platform_admin() then
    raise exception 'Platform administrator access required.';
  end if;
  if p_status not in ('active','suspended') then
    raise exception 'Only active and suspended tenant states are supported.';
  end if;
  if length(clean_note)<5 then
    raise exception 'An audit reason of at least 5 characters is required.';
  end if;

  select status into previous_status
  from public.restaurants
  where id=p_restaurant_id
  for update;

  if not found then
    raise exception 'Restaurant tenant not found.';
  end if;
  if previous_status not in ('active','suspended','inactive') then
    raise exception 'This restaurant state cannot be changed from the control centre.';
  end if;
  if previous_status=p_status then
    return jsonb_build_object('ok',true,'status',previous_status,'unchanged',true);
  end if;

  update public.restaurants
  set status=p_status
  where id=p_restaurant_id;

  insert into public.platform_audit_logs(
    actor_user_id,restaurant_id,action,target_type,target_id,metadata
  ) values (
    auth.uid(),
    p_restaurant_id,
    case when p_status='suspended' then 'restaurant.tenant_suspended' else 'restaurant.tenant_restored' end,
    'restaurant',
    p_restaurant_id::text,
    jsonb_build_object(
      'previous_status',previous_status,
      'new_status',p_status,
      'admin_note',clean_note
    )
  );

  return jsonb_build_object('ok',true,'status',p_status,'unchanged',false);
end;
$$;

revoke all on function tapmenu_private.platform_set_restaurant_status(uuid,text,text) from public,anon;
grant execute on function tapmenu_private.platform_set_restaurant_status(uuid,text,text) to authenticated;

create or replace function public.platform_set_restaurant_status(
  p_restaurant_id uuid,
  p_status text,
  p_admin_note text
) returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select tapmenu_private.platform_set_restaurant_status(p_restaurant_id,p_status,p_admin_note);
$$;

revoke all on function public.platform_set_restaurant_status(uuid,text,text) from public,anon;
grant execute on function public.platform_set_restaurant_status(uuid,text,text) to authenticated;
