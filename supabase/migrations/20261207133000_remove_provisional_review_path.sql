-- Payment review now always requires an explicit Super Admin decision.
-- Android notifications only annotate pending submissions and cannot create provisional subscriptions.
CREATE OR REPLACE FUNCTION public.platform_review_billing_payment(
  p_submission_id uuid,
  p_decision text,
  p_admin_note text DEFAULT ''::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_payment public.billing_payment_submissions%rowtype;
  v_interval text;
  v_plan_name text;
  v_end timestamptz;
BEGIN
  if auth.uid() is null or not tapmenu_private.is_platform_admin() then
    raise exception 'Platform administrator access is required.';
  end if;
  if p_decision not in ('approve','reject') then
    raise exception 'Decision must be approve or reject.';
  end if;

  select * into v_payment
  from public.billing_payment_submissions
  where id=p_submission_id
  for update;
  if not found then raise exception 'Payment submission not found.'; end if;
  if v_payment.status<>'pending' then raise exception 'This payment has already been reviewed.'; end if;

  if p_decision='reject' then
    update public.billing_payment_submissions
    set status='rejected',
        admin_note=left(coalesce(p_admin_note,''),1000),
        reviewed_by=auth.uid(),
        reviewed_at=now(),
        updated_at=now()
    where id=p_submission_id;

    insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
    values(auth.uid(),v_payment.restaurant_id,'billing.payment_rejected','billing_payment',p_submission_id::text,
      jsonb_build_object('utr_reference',v_payment.utr_reference,'admin_note',left(coalesce(p_admin_note,''),1000),
        'verification','manual_super_admin_review'));
    return;
  end if;

  select sp.billing_interval,sp.name into v_interval,v_plan_name
  from public.subscription_plans sp
  where sp.id=v_payment.plan_id and sp.is_active=true;
  if v_interval not in ('monthly','yearly') then
    raise exception 'The selected plan is no longer available.';
  end if;

  v_end:=case when v_interval='yearly' then now()+interval '1 year' else now()+interval '1 month' end;
  insert into public.subscriptions(restaurant_id,plan_id,status,starts_at,current_period_end)
  values(v_payment.restaurant_id,v_payment.plan_id,'active',now(),v_end)
  on conflict(restaurant_id) do update set
    plan_id=excluded.plan_id,
    status='active',
    starts_at=excluded.starts_at,
    current_period_end=excluded.current_period_end,
    updated_at=now();

  update public.restaurants
  set plan_id=v_payment.plan_id,updated_at=now()
  where id=v_payment.restaurant_id;

  update public.billing_payment_submissions
  set status='approved',
      admin_note=left(coalesce(p_admin_note,''),1000),
      reviewed_by=auth.uid(),
      reviewed_at=now(),
      updated_at=now()
  where id=p_submission_id;

  insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
  values(auth.uid(),v_payment.restaurant_id,'billing.payment_approved','billing_payment',p_submission_id::text,
    jsonb_build_object('plan_id',v_payment.plan_id,'plan_name',v_plan_name,
      'amount_paise',v_payment.amount_paise,'period_end',v_end,
      'verification','manual_super_admin_review'));
END;
$function$;
