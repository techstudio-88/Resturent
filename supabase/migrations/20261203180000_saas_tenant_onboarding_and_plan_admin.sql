-- Self-serve multi-tenant restaurant onboarding and platform plan administration.
create or replace function tapmenu_private.create_restaurant_workspace(p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := (select auth.uid());
  clean_name text := left(trim(coalesce(p_name,'')),160);
  base_slug text;
  new_slug text;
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
    values(clean_name,new_slug,'active',caller,trial_plan.id,'#401522','#D8B77A')
    returning id into new_restaurant_id;
  insert into public.restaurant_settings(restaurant_id)
    values(new_restaurant_id)
    on conflict (restaurant_id) do nothing;
  insert into public.restaurant_members(restaurant_id,user_id,role,is_active) values(new_restaurant_id,caller,'owner',true);
  insert into public.subscriptions(restaurant_id,plan_id,status,starts_at,current_period_end) values(new_restaurant_id,trial_plan.id,'trialing',now(),now()+interval '14 days');
  insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
    values(caller,new_restaurant_id,'restaurant.self_serve_created','restaurant',new_restaurant_id::text,jsonb_build_object('trial_plan',trial_plan.code,'trial_days',14));
  return jsonb_build_object('ok',true,'restaurant_id',new_restaurant_id,'slug',new_slug,'trial_ends_at',now()+interval '14 days');
end $$;
revoke execute on function tapmenu_private.create_restaurant_workspace(text) from PUBLIC;
revoke execute on function tapmenu_private.create_restaurant_workspace(text) from anon;
grant execute on function tapmenu_private.create_restaurant_workspace(text) to authenticated;
create or replace function public.create_restaurant_workspace(p_name text)
returns jsonb language sql set search_path = '' as $$ select tapmenu_private.create_restaurant_workspace(p_name); $$;
revoke execute on function public.create_restaurant_workspace(text) from PUBLIC;
revoke execute on function public.create_restaurant_workspace(text) from anon;
grant execute on function public.create_restaurant_workspace(text) to authenticated;

create or replace function tapmenu_private.platform_upsert_plan(
 p_id uuid,p_code text,p_name text,p_description text,p_price_paise bigint,p_interval text,p_limits jsonb,p_features jsonb,p_is_active boolean
) returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid; clean_code text:=lower(trim(coalesce(p_code,''))); clean_name text:=left(trim(coalesce(p_name,'')),80);
begin
 if not tapmenu_private.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
 if clean_code !~ '^[a-z0-9][a-z0-9_-]{1,39}$' then raise exception 'Plan code must be 2-40 lowercase letters, numbers, hyphens or underscores'; end if;
 if length(clean_name)<2 then raise exception 'Plan name must be at least 2 characters'; end if;
 if p_price_paise<0 or p_price_paise>100000000 then raise exception 'Invalid plan price'; end if;
 if p_interval not in ('monthly','yearly','quarterly','custom') then raise exception 'Invalid billing interval'; end if;
 if jsonb_typeof(coalesce(p_limits,'{}'::jsonb))<>'object' or jsonb_typeof(coalesce(p_features,'[]'::jsonb))<>'array' then raise exception 'Invalid plan limits or features'; end if;
 insert into public.subscription_plans(id,code,name,description,price_paise,billing_interval,limits,features,is_active)
 values(coalesce(p_id,gen_random_uuid()),clean_code,clean_name,left(coalesce(p_description,''),500),p_price_paise,p_interval,coalesce(p_limits,'{}'::jsonb),coalesce(p_features,'[]'::jsonb),coalesce(p_is_active,true))
 on conflict(code) do update set name=excluded.name,description=excluded.description,price_paise=excluded.price_paise,billing_interval=excluded.billing_interval,limits=excluded.limits,features=excluded.features,is_active=excluded.is_active,updated_at=now()
 returning id into result_id;
 insert into public.platform_audit_logs(actor_user_id,action,target_type,target_id,metadata)
 values(auth.uid(),'subscription_plan.upsert','subscription_plan',result_id::text,jsonb_build_object('code',clean_code,'interval',p_interval,'price_paise',p_price_paise,'is_active',p_is_active));
 return result_id;
end $$;
revoke execute on function tapmenu_private.platform_upsert_plan(uuid,text,text,text,bigint,text,jsonb,jsonb,boolean) from PUBLIC;
revoke execute on function tapmenu_private.platform_upsert_plan(uuid,text,text,text,bigint,text,jsonb,jsonb,boolean) from anon;
grant execute on function tapmenu_private.platform_upsert_plan(uuid,text,text,text,bigint,text,jsonb,jsonb,boolean) to authenticated;
create or replace function public.platform_upsert_plan(
 p_id uuid,p_code text,p_name text,p_description text,p_price_paise bigint,p_interval text,p_limits jsonb,p_features jsonb,p_is_active boolean
) returns uuid language sql set search_path = '' as $$
 select tapmenu_private.platform_upsert_plan(p_id,p_code,p_name,p_description,p_price_paise,p_interval,p_limits,p_features,p_is_active);
$$;
revoke execute on function public.platform_upsert_plan(uuid,text,text,text,bigint,text,jsonb,jsonb,boolean) from PUBLIC;
revoke execute on function public.platform_upsert_plan(uuid,text,text,text,bigint,text,jsonb,jsonb,boolean) from anon;
grant execute on function public.platform_upsert_plan(uuid,text,text,text,bigint,text,jsonb,jsonb,boolean) to authenticated;
