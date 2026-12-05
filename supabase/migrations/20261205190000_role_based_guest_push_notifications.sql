-- Role-aware staff alerts plus private guest order push subscriptions.

create table if not exists public.notification_reads (
 notification_id bigint not null references public.notifications(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 read_at timestamptz not null default now(),
 primary key(notification_id,user_id)
);
alter table public.notification_reads enable row level security;
revoke all on public.notification_reads from public,anon;
grant select,insert,update on public.notification_reads to authenticated;
drop policy if exists notification_reads_select_self on public.notification_reads;
create policy notification_reads_select_self on public.notification_reads
for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists notification_reads_insert_self on public.notification_reads;
create policy notification_reads_insert_self on public.notification_reads
for insert to authenticated with check(
 user_id=(select auth.uid()) and exists(
  select 1 from public.notifications n
  where n.id=notification_reads.notification_id
 )
);
drop policy if exists notification_reads_update_self on public.notification_reads;
create policy notification_reads_update_self on public.notification_reads
for update to authenticated using(user_id=(select auth.uid()))
with check(user_id=(select auth.uid()) and exists(
 select 1 from public.notifications n
 where n.id=notification_reads.notification_id and tapmenu_private.is_restaurant_member(n.restaurant_id)
));


drop policy if exists notifications_member_read on public.notifications;
create policy notifications_member_read on public.notifications
for select to authenticated using (
 exists(
  select 1 from public.restaurant_members rm
  where rm.restaurant_id=notifications.restaurant_id
    and rm.user_id=(select auth.uid()) and rm.is_active=true
    and notifications.type not like 'guest_%'
    and (
      rm.role in ('owner','manager')
      or (rm.role='waiter' and notifications.type in ('new_order','assist','service_request','order_accepted','order_preparing','order_ready','order_served','order_cancelled','order_rejected'))
      or (rm.role='kitchen' and notifications.type in ('new_order','order_accepted','order_preparing','order_ready','order_cancelled','order_rejected'))
      or (rm.role='cashier' and notifications.type in ('new_order','payment_received','order_completed','order_cancelled','order_rejected'))
    )
 )
);

create table if not exists public.guest_push_subscriptions (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade,
 endpoint text not null,
 p256dh text not null,
 auth text not null,
 user_agent text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint guest_push_endpoint_https check(endpoint like 'https://%'),
 constraint guest_push_keys_length check(length(p256dh) between 20 and 256 and length(auth) between 8 and 256)
);
create unique index if not exists guest_push_order_endpoint_idx on public.guest_push_subscriptions(order_id,endpoint);
create index if not exists guest_push_order_idx on public.guest_push_subscriptions(order_id);
alter table public.guest_push_subscriptions enable row level security;
revoke all on public.guest_push_subscriptions from public,anon,authenticated;
grant all on public.guest_push_subscriptions to service_role;

create or replace function public.register_guest_order_push(p_public_token text,p_endpoint text,p_p256dh text,p_auth text,p_user_agent text default '')
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_order public.orders%rowtype; v_host text;
begin
 v_host:=lower(split_part(split_part(coalesce(p_endpoint,''),'://',2),'/',1));
 if length(coalesce(p_public_token,'')) not between 32 and 128 or coalesce(p_endpoint,'') not like 'https://%'
 or length(coalesce(p_endpoint,'')) not between 20 and 2048 or length(coalesce(p_p256dh,'')) not between 20 and 256
 or length(coalesce(p_auth,'')) not between 8 and 256
 or not (v_host in ('fcm.googleapis.com','web.push.apple.com','updates.push.services.mozilla.com','push.services.mozilla.com','push.api.opera.com')
   or v_host like '%.notify.windows.com' or v_host like '%.push.services.mozilla.com') then
  raise exception 'Invalid notification subscription'; end if;
 select * into v_order from public.orders where public_token=p_public_token limit 1;
 if v_order.id is null then raise exception 'Order link is invalid'; end if;
 if v_order.status in ('completed','cancelled','rejected') then raise exception 'Notifications are no longer available for this closed order'; end if;
 if not exists(select 1 from public.restaurants r where r.id=v_order.restaurant_id and r.status='active') then raise exception 'Restaurant is not active'; end if;
 insert into public.guest_push_subscriptions(restaurant_id,order_id,endpoint,p256dh,auth,user_agent,updated_at)
 values(v_order.restaurant_id,v_order.id,p_endpoint,p_p256dh,p_auth,left(coalesce(p_user_agent,''),400),now())
 on conflict(order_id,endpoint) do update set restaurant_id=excluded.restaurant_id,order_id=excluded.order_id,p256dh=excluded.p256dh,auth=excluded.auth,user_agent=excluded.user_agent,updated_at=now();
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.register_guest_order_push(text,text,text,text,text) from public;
grant execute on function public.register_guest_order_push(text,text,text,text,text) to anon,authenticated;

create or replace function tapmenu_private.notify_order_lifecycle()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_title text; v_body text; v_type text;
begin
 if new.status is distinct from old.status then
  v_type:='order_'||new.status;
  v_title:=case new.status when 'accepted' then 'Order accepted' when 'preparing' then 'Kitchen started preparing'
   when 'ready' then 'Order ready' when 'served' then 'Order served' when 'completed' then 'Order completed'
   when 'cancelled' then 'Order cancelled' when 'rejected' then 'Order update' else 'Order status updated' end;
  v_body:='Order #'||new.order_no||' is now '||replace(new.status,'_',' ')||'.';
  insert into public.notifications(restaurant_id,target_type,type,title,body,order_id) values(new.restaurant_id,'staff',v_type,v_title,v_body,new.id);
  insert into public.notifications(restaurant_id,target_type,type,title,body,order_id) values(new.restaurant_id,'guest','guest_order_status',v_title,v_body,new.id);
 end if;
 if new.payment_status is distinct from old.payment_status and new.payment_status='paid' then
  insert into public.notifications(restaurant_id,target_type,type,title,body,order_id)
  values(new.restaurant_id,'staff','payment_received','Payment received','Payment for order #'||new.order_no||' has been marked as paid.',new.id);
  insert into public.notifications(restaurant_id,target_type,type,title,body,order_id)
  values(new.restaurant_id,'guest','guest_payment_received','Payment confirmed','Payment for order #'||new.order_no||' is confirmed.',new.id);
 end if;
 return new;
end;
$$;
drop trigger if exists orders_notify_lifecycle on public.orders;
create trigger orders_notify_lifecycle after update of status,payment_status on public.orders
for each row execute function tapmenu_private.notify_order_lifecycle();

notify pgrst, 'reload schema';
