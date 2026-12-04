-- Restrict team role and access changes to the restaurant owner and record every change.
create or replace function tapmenu_private.staff_update_team_member(
  p_restaurant_id uuid,
  p_member_id uuid,
  p_role text default null,
  p_is_active boolean default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  target public.restaurant_members%rowtype;
  next_role text;
  next_active boolean;
begin
  if caller is null then
    raise exception 'Sign in is required.';
  end if;

  if not exists (
    select 1 from public.restaurant_members owner_member
    where owner_member.restaurant_id = p_restaurant_id
      and owner_member.user_id = caller
      and owner_member.role = 'owner'
      and owner_member.is_active = true
  ) then
    raise exception 'Only the active restaurant owner can change staff access.';
  end if;

  if p_role is null and p_is_active is null then
    raise exception 'Choose a role or access change.';
  end if;

  if p_role is not null and p_role not in ('manager','kitchen','waiter','cashier') then
    raise exception 'Unsupported staff role.';
  end if;

  select * into target
  from public.restaurant_members
  where id = p_member_id
    and restaurant_id = p_restaurant_id
  for update;

  if not found then
    raise exception 'Team member not found in this workspace.';
  end if;

  if target.role = 'owner' then
    raise exception 'The restaurant owner role cannot be changed here.';
  end if;

  next_role := coalesce(p_role,target.role);
  next_active := coalesce(p_is_active,target.is_active);

  update public.restaurant_members
  set role = next_role,
      is_active = next_active
  where id = p_member_id
    and restaurant_id = p_restaurant_id;

  insert into public.platform_audit_logs(
    actor_user_id, restaurant_id, action, target_type, target_id, metadata
  ) values (
    caller,
    p_restaurant_id,
    'team.member_access_updated',
    'restaurant_member',
    p_member_id::text,
    jsonb_build_object(
      'member_user_id', target.user_id,
      'previous_role', target.role,
      'new_role', next_role,
      'previous_is_active', target.is_active,
      'new_is_active', next_active
    )
  );

  return jsonb_build_object('ok',true,'role',next_role,'is_active',next_active);
end;
$$;

revoke all on function tapmenu_private.staff_update_team_member(uuid,uuid,text,boolean) from public, anon;
grant execute on function tapmenu_private.staff_update_team_member(uuid,uuid,text,boolean) to authenticated;

create or replace function public.staff_update_team_member(
  p_restaurant_id uuid,
  p_member_id uuid,
  p_role text default null,
  p_is_active boolean default null
) returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select tapmenu_private.staff_update_team_member(p_restaurant_id,p_member_id,p_role,p_is_active);
$$;

revoke all on function public.staff_update_team_member(uuid,uuid,text,boolean) from public, anon;
grant execute on function public.staff_update_team_member(uuid,uuid,text,boolean) to authenticated;
