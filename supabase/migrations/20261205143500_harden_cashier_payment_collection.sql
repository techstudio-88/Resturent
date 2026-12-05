-- Restrict cashier shift creation to signed-in restaurant members.
revoke all on function public.cashier_open_shift(uuid,integer) from public,anon;
grant execute on function public.cashier_open_shift(uuid,integer) to authenticated;
revoke all on function public.cashier_open_shift(integer) from public,anon,authenticated;

-- UPI/card entries require a transaction reference; a screenshot or UI state alone is not gateway verification.
create or replace function public.cashier_collect_payment(p_order_id uuid,p_method text,p_amount_paise integer,p_external_ref text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_order public.orders%rowtype; v_role text; v_paid bigint; v_due bigint; v_ref text:=left(trim(coalesce(p_external_ref,'')),120); v_new_paid bigint;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 if p_method not in ('cash','upi','card') then raise exception 'Unsupported payment method'; end if;
 if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Enter a valid payment amount'; end if;
 if p_method in ('upi','card') and v_ref='' then raise exception 'Enter the payment reference after confirming it in your UPI app or card terminal'; end if;
 select rm.role into v_role from public.restaurant_members rm join public.orders o on o.restaurant_id=rm.restaurant_id where o.id=p_order_id and rm.user_id=(select auth.uid()) and rm.is_active=true;
 if v_role is null or v_role not in ('owner','manager','cashier') then raise exception 'Cashier or management role required'; end if;
 select * into v_order from public.orders where id=p_order_id for update;
 if v_order.id is null then raise exception 'Order not found'; end if;
 if v_order.payment_status='paid' then raise exception 'This bill is already paid'; end if;
 if v_ref<>'' then
  perform pg_advisory_xact_lock(hashtextextended(v_order.restaurant_id::text||':'||lower(v_ref),0));
  if exists(select 1 from public.payment_records pr where pr.restaurant_id=v_order.restaurant_id and lower(coalesce(pr.external_ref,''))=lower(v_ref) and pr.status='paid') then raise exception 'This UPI/card reference has already been recorded'; end if;
 end if;
 select coalesce(sum(pr.amount_paise),0) into v_paid from public.payment_records pr where pr.order_id=p_order_id and pr.status='paid';
 v_due:=greatest(0,v_order.total_paise-v_paid);
 if p_amount_paise>v_due then raise exception 'Payment exceeds the remaining balance'; end if;
 update public.payment_records set status='cancelled' where order_id=p_order_id and status='pending';
 insert into public.payment_records(restaurant_id,order_id,provider,method,amount_paise,currency,status,external_ref,paid_at,recorded_by)
 values(v_order.restaurant_id,p_order_id,'manual',p_method,p_amount_paise,v_order.currency,'paid',nullif(v_ref,''),now(),(select auth.uid()));
 v_new_paid:=v_paid+p_amount_paise;
 update public.orders set payment_status=case when v_new_paid>=v_order.total_paise then 'paid' else 'pending' end,
  payment_method=case when v_paid=0 then p_method when payment_method=p_method then p_method else 'split' end,updated_at=now()
 where id=p_order_id;
 return jsonb_build_object('ok',true,'paid_paise',v_new_paid,'due_paise',greatest(0,v_order.total_paise-v_new_paid),'payment_status',case when v_new_paid>=v_order.total_paise then 'paid' else 'pending' end);
end;
$$;
revoke all on function public.cashier_collect_payment(uuid,text,integer,text) from public,anon;
grant execute on function public.cashier_collect_payment(uuid,text,integer,text) to authenticated;
