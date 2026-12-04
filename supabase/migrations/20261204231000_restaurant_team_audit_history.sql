-- Give workspace owners and managers a read-only view of recent team access changes.
create or replace function tapmenu_private.get_restaurant_team_audit(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare result jsonb;
begin
  if not exists (
    select 1 from public.restaurant_members rm
    where rm.restaurant_id = p_restaurant_id
      and rm.user_id = (select auth.uid())
      and rm.is_active = true
      and rm.role in ('owner','manager')
  ) then
    raise exception 'Only active owners and managers can view team access history.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', log.id,
    'action', log.action,
    'target_id', log.target_id,
    'created_at', log.created_at,
    'metadata', log.metadata,
    'actor_name', coalesce(nullif(profile.display_name,''), split_part(coalesce(actor.email,''),'@',1), 'Workspace admin')
  ) order by log.created_at desc), '[]'::jsonb)
  into result
  from (
    select id, actor_user_id, action, target_id, created_at, metadata
    from public.platform_audit_logs
    where restaurant_id = p_restaurant_id
      and action = 'team.member_access_updated'
    order by created_at desc
    limit 25
  ) log
  left join auth.users actor on actor.id = log.actor_user_id
  left join public.profiles profile on profile.id = log.actor_user_id;

  return result;
end;
$$;

revoke all on function tapmenu_private.get_restaurant_team_audit(uuid) from public, anon;
grant execute on function tapmenu_private.get_restaurant_team_audit(uuid) to authenticated;

create or replace function public.get_restaurant_team_audit(p_restaurant_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select tapmenu_private.get_restaurant_team_audit(p_restaurant_id);
$$;

revoke all on function public.get_restaurant_team_audit(uuid) from public, anon;
grant execute on function public.get_restaurant_team_audit(uuid) to authenticated;
