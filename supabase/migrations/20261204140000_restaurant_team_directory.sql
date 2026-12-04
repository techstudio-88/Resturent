create or replace function tapmenu_private.get_restaurant_team(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not exists(
    select 1 from public.restaurant_members rm
    where rm.restaurant_id=p_restaurant_id
      and rm.user_id=(select auth.uid())
      and rm.is_active=true
      and rm.role in ('owner','manager')
  ) then
    raise exception 'Only restaurant owners and managers can view team details';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',rm.id,'user_id',rm.user_id,'email',u.email,
    'display_name',coalesce(nullif(p.display_name,''),split_part(coalesce(u.email,''),'@',1)),
    'role',rm.role,'is_active',rm.is_active,'created_at',rm.created_at
  ) order by case rm.role when 'owner' then 0 when 'manager' then 1 else 2 end,rm.created_at), '[]'::jsonb)
  into result
  from public.restaurant_members rm
  join auth.users u on u.id=rm.user_id
  left join public.profiles p on p.id=rm.user_id
  where rm.restaurant_id=p_restaurant_id;
  return result;
end;
$$;
revoke all on function tapmenu_private.get_restaurant_team(uuid) from public,anon;
grant execute on function tapmenu_private.get_restaurant_team(uuid) to authenticated;
create or replace function public.get_restaurant_team(p_restaurant_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select tapmenu_private.get_restaurant_team(p_restaurant_id);
$$;
revoke all on function public.get_restaurant_team(uuid) from public,anon;
grant execute on function public.get_restaurant_team(uuid) to authenticated;
