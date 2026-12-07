-- Require an explicit Super Admin bank-credit attestation on every manual payment approval.
-- The attestation is an auditable operator confirmation, not an external bank API proof.
create or replace function public.platform_review_billing_payment(
  p_submission_id uuid,
  p_decision text,
  p_admin_note text,
  p_bank_credit_verified boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.billing_payment_submissions%rowtype;
  v_interval text;
  v_plan_name text;
  v_end timestamptz;
  v_note text := left(coalesce(p_admin_note,''),1000);
begin
  if auth.uid() is null or not tapmenu_private.is_platform_admin() then
    raise exception 'Platform administrator access is required.';
  end if;
  if p_decision is null or p_decision not in ('approve','reject') then
    raise exception 'Decision must be approve or reject.';
  end if;
  if p_decision='approve' and p_bank_credit_verified is not true then
    raise exception 'Independently verify the actual bank/UPI credit before approving.';
  end if;

  select * into v_payment from public.billing_payment_submissions
  where id=p_submission_id for update;
  if not found then raise exception 'Payment submission not found.'; end if;
  if v_payment.status<>'pending' then raise exception 'This payment has already been reviewed.'; end if;

  if p_decision='reject' then
    if length(trim(coalesce(p_admin_note,'')))<5 then
      raise exception 'A rejection reason of at least 5 characters is required.';
    end if;
    update public.billing_payment_submissions
    set status='rejected',admin_note=v_note,reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
    where id=p_submission_id;
    insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
    values(auth.uid(),v_payment.restaurant_id,'billing.payment_rejected','billing_payment',p_submission_id::text,
      jsonb_build_object('utr_reference',v_payment.utr_reference,'amount_paise',v_payment.amount_paise,
        'admin_note',v_note,'verification','manual_super_admin_review','bank_credit_independently_verified',false));
    return;
  end if;

  if exists (
    select 1 from public.billing_payment_submissions other
    where other.id<>v_payment.id
      and lower(trim(other.utr_reference))=lower(trim(v_payment.utr_reference))
      and other.status in ('pending','approved')
  ) then
    raise exception 'This UTR/reference is already attached to another pending or approved payment.';
  end if;

  select sp.billing_interval,sp.name into v_interval,v_plan_name
  from public.subscription_plans sp where sp.id=v_payment.plan_id and sp.is_active=true;
  if not found then raise exception 'The selected plan is no longer available.'; end if;
  if v_interval not in ('monthly','yearly') then raise exception 'The selected plan is no longer available.'; end if;

  v_end:=case when v_interval='yearly' then now()+interval '1 year' else now()+interval '1 month' end;
  insert into public.subscriptions(restaurant_id,plan_id,status,starts_at,current_period_end)
  values(v_payment.restaurant_id,v_payment.plan_id,'active',now(),v_end)
  on conflict(restaurant_id) do update set plan_id=excluded.plan_id,status='active',
    starts_at=excluded.starts_at,current_period_end=excluded.current_period_end,updated_at=now();

  update public.restaurants set plan_id=v_payment.plan_id,updated_at=now() where id=v_payment.restaurant_id;
  update public.billing_payment_submissions
  set status='approved',admin_note=v_note,reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
  where id=p_submission_id;

  insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
  values(auth.uid(),v_payment.restaurant_id,'billing.payment_approved','billing_payment',p_submission_id::text,
    jsonb_build_object('plan_id',v_payment.plan_id,'plan_name',v_plan_name,'amount_paise',v_payment.amount_paise,
      'utr_reference',v_payment.utr_reference,'period_end',v_end,'verification','manual_super_admin_review',
      'verification_method','manual_bank_credit_confirmation','bank_credit_independently_verified',true));
end;
$$;

-- Disable the old three-argument endpoint so callers cannot bypass the attestation.
revoke all on function public.platform_review_billing_payment(uuid,text,text) from public,anon,authenticated;
revoke all on function public.platform_review_billing_payment(uuid,text,text,boolean) from public,anon;
grant execute on function public.platform_review_billing_payment(uuid,text,text,boolean) to authenticated;

-- Enforce the same served/completed feedback lifecycle in the database for public-token callers.
create or replace function public.submit_guest_feedback(
  p_public_token text,
  p_rating integer,
  p_comment text default ''
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if p_rating not between 1 and 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;
  select * into v_order from public.orders where public_token=p_public_token for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.status not in ('served','completed') then
    raise exception 'Feedback is available after the order has been served.';
  end if;
  insert into public.customer_feedback(restaurant_id,order_id,rating,comment)
  values(v_order.restaurant_id,v_order.id,p_rating,left(coalesce(p_comment,''),500));
  return jsonb_build_object('ok',true);
exception when unique_violation then
  raise exception 'Feedback has already been submitted';
end;
$$;
