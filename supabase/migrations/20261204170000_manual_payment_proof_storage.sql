insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('tapmenu-payment-proofs','tapmenu-payment-proofs',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists tapmenu_payment_proofs_manager_insert on storage.objects;
create policy tapmenu_payment_proofs_manager_insert
on storage.objects for insert to authenticated
with check (
  bucket_id='tapmenu-payment-proofs'
  and (storage.foldername(name))[2]='proofs'
  and tapmenu_private.is_restaurant_manager(((storage.foldername(name))[1])::uuid)
);

drop policy if exists tapmenu_payment_proofs_manager_admin_read on storage.objects;
create policy tapmenu_payment_proofs_manager_admin_read
on storage.objects for select to authenticated
using (
  bucket_id='tapmenu-payment-proofs'
  and (storage.foldername(name))[2]='proofs'
  and (
    tapmenu_private.is_platform_admin()
    or tapmenu_private.is_restaurant_manager(((storage.foldername(name))[1])::uuid)
  )
);

create or replace function public.create_billing_payment_submission(
  p_plan_id uuid,
  p_utr_reference text,
  p_proof_url text default '',
  p_customer_note text default ''
) returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_restaurant_id uuid;
  v_amount bigint;
  v_interval text;
  v_id uuid;
  v_proof text := trim(coalesce(p_proof_url,''));
begin
  if auth.uid() is null then raise exception 'Sign in is required.'; end if;
  select rm.restaurant_id into v_restaurant_id
  from public.restaurant_members rm
  where rm.user_id = auth.uid() and rm.is_active = true and rm.role in ('owner','manager')
  order by rm.created_at asc limit 1;
  if v_restaurant_id is null then raise exception 'An active restaurant owner or manager membership is required.'; end if;
  if length(trim(coalesce(p_utr_reference,''))) < 6 or length(trim(p_utr_reference)) > 40
     or trim(p_utr_reference) !~ '^[A-Za-z0-9-]+$' then
    raise exception 'Enter a valid UTR or transaction reference (6–40 letters, numbers or hyphens).';
  end if;
  if length(v_proof) > 1500
     or (v_proof <> '' and v_proof !~ '^https://'
         and v_proof !~ ('^' || v_restaurant_id::text || '/proofs/[A-Za-z0-9._-]+$')) then
    raise exception 'Payment proof must be a secure HTTPS link or a file uploaded to this workspace.';
  end if;
  select sp.price_paise, sp.billing_interval into v_amount, v_interval
  from public.subscription_plans sp
  where sp.id = p_plan_id and sp.is_active = true and sp.price_paise > 0;
  if v_amount is null or v_interval not in ('monthly','yearly') then
    raise exception 'This plan is not available for manual payment.';
  end if;
  insert into public.billing_payment_submissions
    (restaurant_id,plan_id,amount_paise,utr_reference,proof_url,customer_note,submitted_by)
  values
    (v_restaurant_id,p_plan_id,v_amount,trim(p_utr_reference),v_proof,left(coalesce(p_customer_note,''),1000),auth.uid())
  returning id into v_id;
  return v_id;
end;
$function$;

revoke execute on function public.create_billing_payment_submission(uuid,text,text,text) from PUBLIC;
revoke execute on function public.create_billing_payment_submission(uuid,text,text,text) from anon;
grant execute on function public.create_billing_payment_submission(uuid,text,text,text) to authenticated;
