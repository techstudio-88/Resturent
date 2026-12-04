-- Standardise TapMenu trial duration to three days for new and existing trial workspaces.
begin;

update public.subscription_plans
set name = regexp_replace(name, '14[ -]day(s)?', '3-day', 'gi'),
    description = regexp_replace(coalesce(description, ''), '14[ -]day(s)?', '3-day', 'gi')
where code = 'trial';
update public.subscriptions
set current_period_end = least(coalesce(current_period_end, starts_at + interval '3 days'), starts_at + interval '3 days')
where status = 'trialing' and starts_at is not null
  and (current_period_end is null or current_period_end > starts_at + interval '3 days');
create or replace function tapmenu_private.create_restaurant_workspace(p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := (select auth.uid());
  clean_name text := left(trim(coalesce(p_name,'')),160);
  base_slug text; new_slug text;
  trial_plan public.subscription_plans%rowtype;
  new_restaurant_id uuid;
begin
  if caller is null then raise exception 'Sign in is required'; end if;
  if length(clean_name)<2 then raise exception 'Restaurant name must be at least 2 characters'; end if;
  if not exists(select 1 from public.profiles p where p.id=caller and p.disabled_at is null) then raise exception 'This account is not active'; end if;
  if not exists(select 1 from auth.users u where u.id=caller and u.email_confirmed_at is not null) then raise exception 'Verify your email before creating a restaurant workspace'; end if;
  if exists(select 1 from public.restaurant_members rm where rm.user_id=caller and rm.is_active=true) then raise exception 'This account already belongs to a restaurant workspace'; end if;
  select * into trial_plan from public.subscription_plans where code='trial' and is_active=true order by created_at limit 1;
  if trial_plan.id is null then raise exception 'Trial onboarding is not configured. Contact TapMenu support.'; end if;
  base_slug:=trim(both '-' from regexp_replace(lower(clean_name),'[^a-z0-9]+','-','g'));
  if base_slug='' then base_slug:='restaurant'; end if;
  new_slug:=left(base_slug,70)||'-'||substr(replace(gen_random_uuid()::text,'-',''),1,7);
  insert into public.restaurants(name,slug,status,primary_owner_user_id,plan_id,primary_color,accent_color)
    values(clean_name,new_slug,'active',caller,trial_plan.id,'#401522','#D8B77A') returning id into new_restaurant_id;
  insert into public.restaurant_settings(restaurant_id) values(new_restaurant_id) on conflict (restaurant_id) do nothing;
  insert into public.restaurant_members(restaurant_id,user_id,role,is_active) values(new_restaurant_id,caller,'owner',true);
  insert into public.subscriptions(restaurant_id,plan_id,status,starts_at,current_period_end)
    values(new_restaurant_id,trial_plan.id,'trialing',now(),now()+interval '3 days');
  insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
    values(caller,new_restaurant_id,'restaurant.self_serve_created','restaurant',new_restaurant_id::text,jsonb_build_object('trial_plan',trial_plan.code,'trial_days',3));
  return jsonb_build_object('ok',true,'restaurant_id',new_restaurant_id,'slug',new_slug,'trial_ends_at',now()+interval '3 days');
end $$;
revoke execute on function tapmenu_private.create_restaurant_workspace(text) from PUBLIC;
revoke execute on function tapmenu_private.create_restaurant_workspace(text) from anon;
grant execute on function tapmenu_private.create_restaurant_workspace(text) to authenticated;
create or replace function public.create_restaurant_workspace(p_name text)
returns jsonb language sql set search_path = '' as $$ select tapmenu_private.create_restaurant_workspace(p_name); $$;
revoke execute on function public.create_restaurant_workspace(text) from PUBLIC;
revoke execute on function public.create_restaurant_workspace(text) from anon;
grant execute on function public.create_restaurant_workspace(text) to authenticated;
commit;
