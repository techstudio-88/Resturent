-- Complete operational alerts for service-request lifecycle and cashier reconciliation.
-- Existing order/payment/stock/guest-order push triggers remain the source of truth.

create or replace function tapmenu_private.notify_assistance_request_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order_no bigint;
  v_message text;
begin
  if new.status is distinct from old.status then
    v_message := 'Table ' || new.table_code || ' service request (' || new.kind || ') is now ' || replace(new.status, '_', ' ') || '.';
    insert into public.notifications(restaurant_id,target_type,type,title,body)
    values(new.restaurant_id,'staff','service_request_update','Service request updated',v_message);

    select o.id,o.order_no into v_order_id,v_order_no
    from public.orders o
    where o.restaurant_id = new.restaurant_id
      and o.table_id = new.table_id
      and o.status not in ('completed','cancelled','rejected')
    order by o.created_at desc
    limit 1;

    if v_order_id is not null then
      insert into public.notifications(restaurant_id,target_type,type,title,body,order_id)
      values(new.restaurant_id,'guest','guest_service_update',
        case when new.status='resolved' then 'Your request has been handled' else 'Your table request was updated' end,
        'Your request for ' || new.kind || ' at table ' || new.table_code || ' is ' || replace(new.status,'_',' ') || '.',
        v_order_id);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists assistance_requests_notify_updates on public.assistance_requests;
create trigger assistance_requests_notify_updates
after update of status on public.assistance_requests
for each row execute function tapmenu_private.notify_assistance_request_updates();

create or replace function tapmenu_private.notify_cashier_shift_variance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_difference bigint;
begin
  if new.status = 'closed'
     and old.status is distinct from 'closed'
     and new.closing_cash_paise is not null
     and new.expected_cash_paise is not null then
    v_difference := new.closing_cash_paise - new.expected_cash_paise;
    if abs(v_difference) >= 100 then
      insert into public.notifications(restaurant_id,target_type,type,title,body,target_id)
      values(
        new.restaurant_id,
        'staff',
        'cash_variance',
        case when v_difference < 0 then 'Cash shortfall at shift close' else 'Cash overage at shift close' end,
        'Shift reconciliation differs by ₹' || to_char(abs(v_difference)::numeric / 100,'FM999999990.00') || '. Review the cashier closing report.',
        new.cashier_user_id
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists cashier_shifts_notify_variance on public.cashier_shifts;
create trigger cashier_shifts_notify_variance
after update of status,closing_cash_paise on public.cashier_shifts
for each row execute function tapmenu_private.notify_cashier_shift_variance();

create or replace function tapmenu_private.notify_payment_attention()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('failed','refunded','reversed')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    insert into public.notifications(restaurant_id,target_type,type,title,body,order_id)
    values(
      new.restaurant_id,
      'staff',
      'payment_attention',
      case new.status when 'failed' then 'Payment failed' when 'refunded' then 'Payment refunded' else 'Payment reversed' end,
      'A payment record for ₹' || to_char(new.amount_paise::numeric / 100,'FM999999990.00') || ' needs review.',
      new.order_id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists payment_records_notify_attention on public.payment_records;
create trigger payment_records_notify_attention
after insert or update of status on public.payment_records
for each row execute function tapmenu_private.notify_payment_attention();

drop policy if exists notifications_member_read on public.notifications;
create policy notifications_member_read on public.notifications
for select to authenticated
using (
  exists (
    select 1
    from public.restaurant_members rm
    where rm.restaurant_id = notifications.restaurant_id
      and rm.user_id = (select auth.uid())
      and rm.is_active = true
      and notifications.type not like 'guest_%'
      and (
        rm.role in ('owner','manager')
        or (rm.role='waiter' and notifications.type in (
          'new_order','assist','service_request','service_request_update',
          'order_accepted','order_preparing','order_ready','order_served',
          'order_cancelled','order_rejected'
        ))
        or (rm.role='kitchen' and notifications.type in (
          'new_order','order_accepted','order_preparing','order_ready',
          'order_cancelled','order_rejected'
        ))
        or (rm.role='cashier' and notifications.type in (
          'new_order','payment_received','payment_attention',
          'order_completed','order_cancelled','order_rejected'
        ))
      )
  )
);

notify pgrst, 'reload schema';
