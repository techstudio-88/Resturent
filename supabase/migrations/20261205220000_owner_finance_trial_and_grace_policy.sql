-- Owner Finance policy: 3-day trial, 3-day grace window, billing remains reachable.
-- Existing subscriptions keep their stored current_period_end; only new trials use 3 days.

create or replace function tapmenu_private.create_restaurant_workspace(p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := (select auth.uid());
  clean_name text := left(trim(coalesce(p_name,'')),160);
  base_slug text;
  new_slug text;
  trial_plan public.subscription_plans%rowtype;
  new_restaurant_id uuid;
  trial_ends_at timestamptz;
begin
  if caller is null then raise exception 'Sign in is required'; end if;
  if length(clean_name) < 2 then raise exception 'Restaurant name must be at least 2 characters'; end if;
  if not exists (select 1 from public.profiles p where p.id=caller and p.disabled_at is null) then
    raise exception 'This account is not active';
  end if;
  if not exists (select 1 from auth.users u where u.id=caller and u.email_confirmed_at is not null) then
    raise exception 'Verify your email before creating a restaurant workspace';
  end if;
  if exists (select 1 from public.restaurant_members rm where rm.user_id=caller and rm.is_active=true) then
    raise exception 'This account already belongs to a restaurant workspace';
  end if;
  select * into trial_plan from public.subscription_plans
    where code='trial' and is_active=true order by created_at limit 1;
  if trial_plan.id is null then raise exception 'Trial onboarding is not configured. Contact TapMenu support.'; end if;
  base_slug := trim(both '-' from regexp_replace(lower(clean_name), '[^a-z0-9]+', '-', 'g'));
  if base_slug = '' then base_slug := 'restaurant'; end if;
  new_slug := left(base_slug,70) || '-' || substr(replace(gen_random_uuid()::text,'-',''),1,7);
  trial_ends_at := now() + interval '3 days';
  insert into public.restaurants(name,slug,status,primary_owner_user_id,plan_id,primary_color,accent_color)
    values(clean_name,new_slug,'active',caller,trial_plan.id,'#401522','#D8B77A')
    returning id into new_restaurant_id;
  insert into public.restaurant_settings(restaurant_id)
    values(new_restaurant_id)
    on conflict (restaurant_id) do nothing;
  insert into public.restaurant_members(restaurant_id,user_id,role,is_active)
    values(new_restaurant_id,caller,'owner',true);
  insert into public.subscriptions(restaurant_id,plan_id,status,starts_at,current_period_end)
    values(new_restaurant_id,trial_plan.id,'trialing',now(),trial_ends_at);
  insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
    values(caller,new_restaurant_id,'restaurant.self_serve_created','restaurant',new_restaurant_id::text,
      jsonb_build_object('trial_plan',trial_plan.code,'trial_days',3,'grace_days',3));
  return jsonb_build_object('ok',true,'restaurant_id',new_restaurant_id,'slug',new_slug,'trial_ends_at',trial_ends_at,'trial_days',3,'grace_days',3);
end;
$$;
revoke execute on function tapmenu_private.create_restaurant_workspace(text) from PUBLIC, anon;
grant execute on function tapmenu_private.create_restaurant_workspace(text) to authenticated;

create or replace function tapmenu_private.restaurant_subscription_active(p_restaurant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1
    from public.restaurants r
    join public.subscriptions s on s.restaurant_id=r.id
    where r.id=p_restaurant_id
      and r.status='active'
      and s.status in ('active','trialing')
      and s.current_period_end + interval '3 days' > now()
  );
$$;
revoke all on function tapmenu_private.restaurant_subscription_active(uuid) from public, anon;
grant execute on function tapmenu_private.restaurant_subscription_active(uuid) to authenticated;

update public.subscription_plans
set description='3-day evaluation plan', updated_at=now()
where code='trial';
