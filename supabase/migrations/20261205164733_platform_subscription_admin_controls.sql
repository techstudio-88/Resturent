-- Secure Super Admin subscription lifecycle and plan controls.
create or replace function tapmenu_private.platform_manage_subscription(
  p_restaurant_id uuid,
  p_plan_id uuid,
  p_status text,
  p_period_end timestamptz,
  p_admin_note text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  restaurant_row public.restaurants%rowtype;
  existing public.subscriptions%rowtype;
  plan_row public.subscription_plans%rowtype;
  previous_status text;
  previous_plan_id uuid;
  previous_period_end timestamptz;
  next_period_end timestamptz;
  next_starts_at timestamptz;
  clean_note text := left(trim(coalesce(p_admin_note,'')),500);
begin
  if auth.uid() is null or not tapmenu_private.is_platform_admin() then
    raise exception 'Platform administrator access required.';
  end if;
  if p_status not in ('trialing','active','past_due','paused','cancelled','expired') then
    raise exception 'Unsupported subscription status.';
  end if;
  if length(clean_note)<5 then
    raise exception 'An audit reason of at least 5 characters is required.';
  end if;

  select * into restaurant_row from public.restaurants
  where id=p_restaurant_id for update;
  if not found then raise exception 'Restaurant tenant not found.'; end if;

  select * into plan_row from public.subscription_plans
  where id=p_plan_id and is_active=true;
  if not found then raise exception 'Choose an active subscription plan.'; end if;

  select * into existing from public.subscriptions
  where restaurant_id=p_restaurant_id for update;
  previous_status := existing.status;
  previous_plan_id := existing.plan_id;
  previous_period_end := existing.current_period_end;

  next_period_end := coalesce(p_period_end, existing.current_period_end);
  if p_status in ('active','trialing') then
    if next_period_end is null or next_period_end<=now() then
      raise exception 'Active and trial subscriptions must have a future expiry date.';
    end if;
  elsif p_status='cancelled' then
    next_period_end := coalesce(p_period_end, now());
  elsif p_status='expired' then
    next_period_end := coalesce(p_period_end, now());
  end if;

  next_starts_at := case
    when existing.id is null or previous_status in ('cancelled','expired') then now()
    else existing.starts_at
  end;

  insert into public.subscriptions(
    restaurant_id,plan_id,status,starts_at,current_period_end,updated_at
  ) values (
    p_restaurant_id,p_plan_id,p_status,next_starts_at,next_period_end,now()
  )
  on conflict(restaurant_id) do update set
    plan_id=excluded.plan_id,
    status=excluded.status,
    starts_at=excluded.starts_at,
    current_period_end=excluded.current_period_end,
    updated_at=now();

  update public.restaurants set plan_id=p_plan_id,updated_at=now()
  where id=p_restaurant_id;

  insert into public.platform_audit_logs(
    actor_user_id,restaurant_id,action,target_type,target_id,metadata
  ) values (
    auth.uid(),p_restaurant_id,'subscription.admin_managed','subscription',p_restaurant_id::text,
    jsonb_build_object(
      'previous_status',previous_status,
      'new_status',p_status,
      'previous_plan_id',previous_plan_id,
      'new_plan_id',p_plan_id,
      'previous_period_end',previous_period_end,
      'new_period_end',next_period_end,
      'admin_note',clean_note
    )
  );

  return jsonb_build_object(
    'ok',true,
    'restaurant_id',p_restaurant_id,
    'status',p_status,
    'plan_id',p_plan_id,
    'period_end',next_period_end
  );
end;
$$;

revoke all on function tapmenu_private.platform_manage_subscription(uuid,uuid,text,timestamptz,text) from public,anon;
grant execute on function tapmenu_private.platform_manage_subscription(uuid,uuid,text,timestamptz,text) to authenticated;

create or replace function public.platform_manage_subscription(
  p_restaurant_id uuid,
  p_plan_id uuid,
  p_status text,
  p_period_end timestamptz,
  p_admin_note text
) returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select tapmenu_private.platform_manage_subscription(
    p_restaurant_id,p_plan_id,p_status,p_period_end,p_admin_note
  );
$$;

revoke all on function public.platform_manage_subscription(uuid,uuid,text,timestamptz,text) from public,anon;
grant execute on function public.platform_manage_subscription(uuid,uuid,text,timestamptz,text) to authenticated;
