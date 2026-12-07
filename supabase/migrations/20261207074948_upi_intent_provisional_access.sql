alter table public.platform_billing_settings
  add column if not exists upi_id text not null default '';

alter table public.billing_payment_submissions
  add column if not exists provisional_access_granted boolean not null default false,
  add column if not exists provisional_previous_subscription jsonb;

create or replace function public.platform_review_billing_payment(
  p_submission_id uuid,p_decision text,p_admin_note text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.billing_payment_submissions%rowtype;
  v_interval text;
  v_plan_name text;
  v_end timestamptz;
  v_previous jsonb;
  v_current public.subscriptions%rowtype;
  v_was_provisional boolean := false;
  v_expected_start timestamptz;
begin
  if auth.uid() is null or not tapmenu_private.is_platform_admin() then
    raise exception 'Platform administrator access is required.';
  end if;
  if p_decision not in ('approve','reject') then raise exception 'Decision must be approve or reject.'; end if;
  select * into v_payment from public.billing_payment_submissions where id=p_submission_id for update;
  if not found then raise exception 'Payment submission not found.'; end if;
  if v_payment.status<>'pending' then raise exception 'This payment has already been reviewed.'; end if;
  v_was_provisional:=coalesce(v_payment.provisional_access_granted,false);

  if p_decision='reject' then
    if v_was_provisional then
      v_previous:=v_payment.provisional_previous_subscription;
      v_expected_start:=nullif(v_previous->>'provisional_starts_at','')::timestamptz;
      select * into v_current from public.subscriptions where restaurant_id=v_payment.restaurant_id for update;
      if found and v_current.plan_id=v_payment.plan_id and v_current.status='active' and v_current.starts_at=v_expected_start then
        if coalesce((v_previous->>'had_subscription')::boolean,false) then
          update public.subscriptions
          set plan_id=(v_previous->'subscription'->>'plan_id')::uuid,
              status=v_previous->'subscription'->>'status',
              starts_at=(v_previous->'subscription'->>'starts_at')::timestamptz,
              current_period_end=nullif(v_previous->'subscription'->>'current_period_end','')::timestamptz,
              updated_at=now()
          where restaurant_id=v_payment.restaurant_id;
        else
          delete from public.subscriptions where restaurant_id=v_payment.restaurant_id;
        end if;
        update public.restaurants set plan_id=nullif(v_previous->>'restaurant_plan_id','')::uuid,updated_at=now()
        where id=v_payment.restaurant_id;
      end if;
    end if;
    update public.billing_payment_submissions
    set status='rejected',admin_note=left(coalesce(p_admin_note,''),1000),
        reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
    where id=p_submission_id;
    insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
    values(auth.uid(),v_payment.restaurant_id,'billing.payment_rejected','billing_payment',p_submission_id::text,
      jsonb_build_object('utr_reference',v_payment.utr_reference,'admin_note',left(coalesce(p_admin_note,''),1000),
        'provisional_access_revoked',v_was_provisional));
    return;
  end if;

  if v_was_provisional then
    update public.billing_payment_submissions
    set status='approved',admin_note=left(coalesce(p_admin_note,''),1000),
        reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
    where id=p_submission_id;
    insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
    values(auth.uid(),v_payment.restaurant_id,'billing.payment_approved','billing_payment',p_submission_id::text,
      jsonb_build_object('plan_id',v_payment.plan_id,'amount_paise',v_payment.amount_paise,
        'provisional_access_confirmed',true,'period_end',(select s.current_period_end from public.subscriptions s where s.restaurant_id=v_payment.restaurant_id)));
    return;
  end if;

  select sp.billing_interval,sp.name into v_interval,v_plan_name
  from public.subscription_plans sp where sp.id=v_payment.plan_id and sp.is_active=true;
  if v_interval not in ('monthly','yearly') then raise exception 'The selected plan is no longer available.'; end if;
  v_end:=case when v_interval='yearly' then now()+interval '1 year' else now()+interval '1 month' end;
  insert into public.subscriptions(restaurant_id,plan_id,status,starts_at,current_period_end)
  values(v_payment.restaurant_id,v_payment.plan_id,'active',now(),v_end)
  on conflict(restaurant_id) do update set plan_id=excluded.plan_id,status='active',
    starts_at=excluded.starts_at,current_period_end=excluded.current_period_end,updated_at=now();
  update public.restaurants set plan_id=v_payment.plan_id where id=v_payment.restaurant_id;
  update public.billing_payment_submissions
  set status='approved',admin_note=left(coalesce(p_admin_note,''),1000),
      reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
  where id=p_submission_id;
  insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
  values(auth.uid(),v_payment.restaurant_id,'billing.payment_approved','billing_payment',p_submission_id::text,
    jsonb_build_object('plan_id',v_payment.plan_id,'plan_name',v_plan_name,'amount_paise',v_payment.amount_paise,'period_end',v_end));
end;
$function$;


update public.platform_billing_settings
set payment_instructions='Pay the exact plan amount using the generated UPI QR or Open UPI app. Keep the payment reference for your records. Phone notifications are unverified review signals only. Super Admin must independently verify the bank credit before approving.'
where id=true
  and payment_instructions='Pay using the QR code and submit your UTR/reference number below.';
