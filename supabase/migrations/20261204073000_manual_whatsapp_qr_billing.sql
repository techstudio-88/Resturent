-- Manual WhatsApp + QR payment workflow for TapMenu SaaS.
create table if not exists public.platform_billing_settings (
  id boolean primary key default true check (id = true),
  whatsapp_number text not null default '',
  qr_image_url text not null default '',
  payment_instructions text not null default 'Pay using the QR code and submit your UTR/reference number below.',
  updated_at timestamptz not null default now()
);
insert into public.platform_billing_settings (id) values (true) on conflict (id) do nothing;
alter table public.platform_billing_settings enable row level security;
drop policy if exists platform_billing_settings_read on public.platform_billing_settings;
create policy platform_billing_settings_read on public.platform_billing_settings for select to authenticated using (true);
drop policy if exists platform_billing_settings_admin_update on public.platform_billing_settings;
create policy platform_billing_settings_admin_update on public.platform_billing_settings for update to authenticated using (tapmenu_private.is_platform_admin()) with check (tapmenu_private.is_platform_admin());

create table if not exists public.billing_payment_submissions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  plan_id uuid not null references public.subscription_plans(id),
  amount_paise bigint not null check (amount_paise > 0),
  utr_reference text not null,
  proof_url text not null default '',
  customer_note text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text not null default '',
  submitted_by uuid not null references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists billing_payment_submissions_utr_unique on public.billing_payment_submissions (lower(utr_reference));
create index if not exists billing_payment_submissions_status_created_idx on public.billing_payment_submissions (status, created_at desc);
create index if not exists billing_payment_submissions_restaurant_idx on public.billing_payment_submissions (restaurant_id, created_at desc);
alter table public.billing_payment_submissions enable row level security;
drop policy if exists billing_payment_submissions_member_read on public.billing_payment_submissions;
drop policy if exists billing_payment_submissions_manager_read on public.billing_payment_submissions;
create policy billing_payment_submissions_manager_read on public.billing_payment_submissions for select to authenticated using (tapmenu_private.is_restaurant_manager(restaurant_id));
drop policy if exists billing_payment_submissions_admin_read on public.billing_payment_submissions;
create policy billing_payment_submissions_admin_read on public.billing_payment_submissions for select to authenticated using (tapmenu_private.is_platform_admin());

create or replace function public.create_billing_payment_submission(
  p_plan_id uuid, p_utr_reference text, p_proof_url text default '', p_customer_note text default ''
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_restaurant_id uuid; v_amount bigint; v_interval text; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in is required.'; end if;
  select rm.restaurant_id into v_restaurant_id from public.restaurant_members rm
  where rm.user_id=auth.uid() and rm.is_active=true and rm.role in ('owner','manager')
  order by rm.created_at asc limit 1;
  if v_restaurant_id is null then raise exception 'An active restaurant owner or manager membership is required.'; end if;
  if length(trim(coalesce(p_utr_reference,'')))<6 or length(trim(p_utr_reference))>40 or trim(p_utr_reference) !~ '^[A-Za-z0-9-]+$' then
    raise exception 'Enter a valid UTR or transaction reference (6–40 letters, numbers or hyphens).';
  end if;
  if length(coalesce(p_proof_url,''))>1500 or (p_proof_url<>'' and p_proof_url !~ '^https://') then
    raise exception 'Payment proof must be an HTTPS link.';
  end if;
  select sp.price_paise,sp.billing_interval into v_amount,v_interval from public.subscription_plans sp
  where sp.id=p_plan_id and sp.is_active=true and sp.price_paise>0;
  if v_amount is null or v_interval not in ('monthly','yearly') then raise exception 'This plan is not available for manual payment.'; end if;
  insert into public.billing_payment_submissions(restaurant_id,plan_id,amount_paise,utr_reference,proof_url,customer_note,submitted_by)
  values(v_restaurant_id,p_plan_id,v_amount,trim(p_utr_reference),coalesce(p_proof_url,''),left(coalesce(p_customer_note,''),1000),auth.uid())
  returning id into v_id;
  return v_id;
end; $$;

create or replace function public.platform_review_billing_payment(p_submission_id uuid,p_decision text,p_admin_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v_payment public.billing_payment_submissions%rowtype; v_interval text; v_plan_name text; v_end timestamptz;
begin
  if auth.uid() is null or not tapmenu_private.is_platform_admin() then raise exception 'Platform administrator access is required.'; end if;
  if p_decision not in ('approve','reject') then raise exception 'Decision must be approve or reject.'; end if;
  select * into v_payment from public.billing_payment_submissions where id=p_submission_id for update;
  if not found then raise exception 'Payment submission not found.'; end if;
  if v_payment.status<>'pending' then raise exception 'This payment has already been reviewed.'; end if;
  if p_decision='reject' then
    update public.billing_payment_submissions set status='rejected',admin_note=left(coalesce(p_admin_note,''),1000),reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_submission_id;
    insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
    values(auth.uid(),v_payment.restaurant_id,'billing.payment_rejected','billing_payment',p_submission_id::text,jsonb_build_object('utr_reference',v_payment.utr_reference,'admin_note',left(coalesce(p_admin_note,''),1000)));
    return;
  end if;
  select sp.billing_interval,sp.name into v_interval,v_plan_name from public.subscription_plans sp where sp.id=v_payment.plan_id and sp.is_active=true;
  if v_interval not in ('monthly','yearly') then raise exception 'The selected plan is no longer available.'; end if;
  v_end:=case when v_interval='yearly' then now()+interval '1 year' else now()+interval '1 month' end;
  insert into public.subscriptions(restaurant_id,plan_id,status,starts_at,current_period_end)
  values(v_payment.restaurant_id,v_payment.plan_id,'active',now(),v_end)
  on conflict(restaurant_id) do update set plan_id=excluded.plan_id,status='active',starts_at=excluded.starts_at,current_period_end=excluded.current_period_end,updated_at=now();
  update public.restaurants set plan_id=v_payment.plan_id where id=v_payment.restaurant_id;
  update public.billing_payment_submissions set status='approved',admin_note=left(coalesce(p_admin_note,''),1000),reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_submission_id;
  insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
  values(auth.uid(),v_payment.restaurant_id,'billing.payment_approved','billing_payment',p_submission_id::text,jsonb_build_object('plan_id',v_payment.plan_id,'plan_name',v_plan_name,'amount_paise',v_payment.amount_paise,'period_end',v_end));
end; $$;

revoke all on function public.create_billing_payment_submission(uuid,text,text,text) from public,anon;
grant execute on function public.create_billing_payment_submission(uuid,text,text,text) to authenticated;
revoke all on function public.platform_review_billing_payment(uuid,text,text) from public,anon;
grant execute on function public.platform_review_billing_payment(uuid,text,text) to authenticated;
grant select on public.platform_billing_settings to authenticated;
grant update on public.platform_billing_settings to authenticated;
grant select on public.billing_payment_submissions to authenticated;
