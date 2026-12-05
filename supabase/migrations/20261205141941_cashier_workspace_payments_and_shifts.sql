alter table public.payment_records add column if not exists recorded_by uuid references auth.users(id) on delete set null;

create table if not exists public.cashier_shifts (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 cashier_user_id uuid not null references auth.users(id) on delete restrict,
 opening_cash_paise integer not null default 0 check(opening_cash_paise>=0),
 expected_cash_paise integer not null default 0 check(expected_cash_paise>=0),
 closing_cash_paise integer check(closing_cash_paise>=0),
 status text not null default 'open' check(status in ('open','closed')),
 notes text not null default '',
 opened_at timestamptz not null default now(),
 closed_at timestamptz
);
create unique index if not exists cashier_shifts_one_open_per_user on public.cashier_shifts(restaurant_id,cashier_user_id) where status='open';
create index if not exists cashier_shifts_restaurant_opened_idx on public.cashier_shifts(restaurant_id,opened_at desc);
create table if not exists public.cashier_cash_movements (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 shift_id uuid not null references public.cashier_shifts(id) on delete cascade,
 cashier_user_id uuid not null references auth.users(id) on delete restrict,
 movement_type text not null check(movement_type in ('cash_in','cash_out')),
 amount_paise integer not null check(amount_paise>0),
 reason text not null,
 created_at timestamptz not null default now()
);
create index if not exists cashier_cash_movements_shift_idx on public.cashier_cash_movements(shift_id,created_at);
alter table public.cashier_shifts enable row level security;
alter table public.cashier_cash_movements enable row level security;
drop policy if exists cashier_shifts_select_members on public.cashier_shifts;
create policy cashier_shifts_select_members on public.cashier_shifts for select to authenticated using (
 exists(select 1 from public.restaurant_members rm where rm.restaurant_id=cashier_shifts.restaurant_id and rm.user_id=(select auth.uid()) and rm.is_active and rm.role in ('owner','manager','cashier'))
);
drop policy if exists cashier_movements_select_members on public.cashier_cash_movements;
create policy cashier_movements_select_members on public.cashier_cash_movements for select to authenticated using (
 exists(select 1 from public.restaurant_members rm where rm.restaurant_id=cashier_cash_movements.restaurant_id and rm.user_id=(select auth.uid()) and rm.is_active and rm.role in ('owner','manager','cashier'))
);
grant select on public.cashier_shifts,public.cashier_cash_movements to authenticated;
revoke all on public.cashier_shifts,public.cashier_cash_movements from anon;

create or replace function public.cashier_collect_payment(p_order_id uuid,p_method text,p_amount_paise integer,p_external_ref text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_order public.orders%rowtype; v_role text; v_paid bigint; v_due bigint; v_ref text:=left(trim(coalesce(p_external_ref,'')),120); v_new_paid bigint;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 if p_method not in ('cash','upi','card') then raise exception 'Unsupported payment method'; end if;
 if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Enter a valid payment amount'; end if;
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

create or replace function public.cashier_open_shift(p_opening_cash_paise integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_restaurant uuid; v_role text; v_shift public.cashier_shifts%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 if p_opening_cash_paise is null or p_opening_cash_paise<0 then raise exception 'Opening cash cannot be negative'; end if;
 select rm.restaurant_id,rm.role into v_restaurant,v_role from public.restaurant_members rm where rm.user_id=(select auth.uid()) and rm.is_active and rm.role in ('owner','manager','cashier') order by case rm.role when 'cashier' then 0 else 1 end limit 1;
 if v_restaurant is null then raise exception 'Cashier workspace access required'; end if;
 insert into public.cashier_shifts(restaurant_id,cashier_user_id,opening_cash_paise,expected_cash_paise) values(v_restaurant,(select auth.uid()),p_opening_cash_paise,p_opening_cash_paise) returning * into v_shift;
 return jsonb_build_object('ok',true,'shift_id',v_shift.id,'opened_at',v_shift.opened_at);
end;
$$;

create or replace function public.cashier_record_cash_movement(p_shift_id uuid,p_movement_type text,p_amount_paise integer,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_shift public.cashier_shifts%rowtype; v_role text;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 if p_movement_type not in ('cash_in','cash_out') then raise exception 'Invalid cash movement type'; end if;
 if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Enter a valid amount'; end if;
 if length(trim(coalesce(p_reason,'')))<3 then raise exception 'Enter a short reason'; end if;
 select * into v_shift from public.cashier_shifts where id=p_shift_id for update;
 if v_shift.id is null or v_shift.status<>'open' then raise exception 'Open shift not found'; end if;
 select rm.role into v_role from public.restaurant_members rm where rm.restaurant_id=v_shift.restaurant_id and rm.user_id=(select auth.uid()) and rm.is_active;
 if v_role is null or v_role not in ('owner','manager','cashier') then raise exception 'Cashier access required'; end if;
 insert into public.cashier_cash_movements(restaurant_id,shift_id,cashier_user_id,movement_type,amount_paise,reason) values(v_shift.restaurant_id,v_shift.id,(select auth.uid()),p_movement_type,p_amount_paise,left(trim(p_reason),240));
 return jsonb_build_object('ok',true);
end;
$$;

create or replace function public.cashier_close_shift(p_shift_id uuid,p_counted_cash_paise integer,p_notes text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_shift public.cashier_shifts%rowtype; v_role text; v_cash_paid bigint; v_cash_in bigint; v_cash_out bigint; v_expected bigint;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 if p_counted_cash_paise is null or p_counted_cash_paise<0 then raise exception 'Counted cash cannot be negative'; end if;
 select * into v_shift from public.cashier_shifts where id=p_shift_id for update;
 if v_shift.id is null or v_shift.status<>'open' then raise exception 'Open shift not found'; end if;
 select rm.role into v_role from public.restaurant_members rm where rm.restaurant_id=v_shift.restaurant_id and rm.user_id=(select auth.uid()) and rm.is_active;
 if v_role is null or v_role not in ('owner','manager','cashier') then raise exception 'Cashier access required'; end if;
 select coalesce(sum(pr.amount_paise),0) into v_cash_paid from public.payment_records pr where pr.restaurant_id=v_shift.restaurant_id and pr.method='cash' and pr.status='paid' and pr.paid_at>=v_shift.opened_at and pr.paid_at<=now() and pr.recorded_by=v_shift.cashier_user_id;
 select coalesce(sum(amount_paise) filter(where movement_type='cash_in'),0),coalesce(sum(amount_paise) filter(where movement_type='cash_out'),0) into v_cash_in,v_cash_out from public.cashier_cash_movements where shift_id=v_shift.id;
 v_expected:=greatest(0,v_shift.opening_cash_paise+v_cash_paid+v_cash_in-v_cash_out);
 update public.cashier_shifts set status='closed',expected_cash_paise=v_expected,closing_cash_paise=p_counted_cash_paise,closed_at=now(),notes=left(coalesce(p_notes,''),500) where id=v_shift.id;
 return jsonb_build_object('ok',true,'expected_cash_paise',v_expected,'counted_cash_paise',p_counted_cash_paise,'difference_paise',p_counted_cash_paise-v_expected);
end;
$$;
revoke all on function public.cashier_collect_payment(uuid,text,integer,text) from public,anon;
revoke all on function public.cashier_open_shift(integer) from public,anon;
revoke all on function public.cashier_record_cash_movement(uuid,text,integer,text) from public,anon;
revoke all on function public.cashier_close_shift(uuid,integer,text) from public,anon;
grant execute on function public.cashier_collect_payment(uuid,text,integer,text) to authenticated;
grant execute on function public.cashier_open_shift(integer) to authenticated;
grant execute on function public.cashier_record_cash_movement(uuid,text,integer,text) to authenticated;
grant execute on function public.cashier_close_shift(uuid,integer,text) to authenticated;
