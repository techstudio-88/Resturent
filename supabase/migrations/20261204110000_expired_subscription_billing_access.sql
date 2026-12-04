-- Keep expired restaurant owners/managers able to reach billing and renew service.
create or replace function tapmenu_private.get_my_billing_context()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller uuid := (select auth.uid());
  disabled boolean;
  admin_flag boolean;
  member_rows jsonb;
begin
  if caller is null then return null; end if;
  select p.disabled_at is not null into disabled from public.profiles p where p.id=caller;
  if not found or coalesce(disabled,true) then
    return jsonb_build_object('user_id',caller,'disabled',true,'is_platform_admin',false,'memberships','[]'::jsonb);
  end if;
  select exists(select 1 from tapmenu_private.platform_admins pa where pa.user_id=caller) into admin_flag;
  select coalesce(jsonb_agg(jsonb_build_object(
    'restaurant_id',r.id,'slug',r.slug,'name',r.name,'status',r.status,'role',rm.role,
    'subscription_active',tapmenu_private.restaurant_subscription_active(r.id),
    'subscription_status',s.status,'current_period_end',s.current_period_end,
    'plan_name',sp.name
  ) order by r.created_at asc),'[]'::jsonb)
  into member_rows
  from public.restaurant_members rm
  join public.restaurants r on r.id=rm.restaurant_id
  left join public.subscriptions s on s.restaurant_id=r.id
  left join public.subscription_plans sp on sp.id=s.plan_id
  where rm.user_id=caller and rm.is_active=true and rm.role in ('owner','manager');
  return jsonb_build_object('user_id',caller,'disabled',false,'is_platform_admin',coalesce(admin_flag,false),'memberships',coalesce(member_rows,'[]'::jsonb));
end $$;
revoke all on function tapmenu_private.get_my_billing_context() from public,anon;
grant execute on function tapmenu_private.get_my_billing_context() to authenticated;
create or replace function public.get_my_billing_context()
returns jsonb language sql stable set search_path = '' as $$
  select tapmenu_private.get_my_billing_context();
$$;
revoke all on function public.get_my_billing_context() from public,anon;
grant execute on function public.get_my_billing_context() to authenticated;
