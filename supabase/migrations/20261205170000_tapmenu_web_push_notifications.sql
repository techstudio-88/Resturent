create extension if not exists pg_net;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_subscriptions_endpoint_length check (length(endpoint) between 20 and 2048),
  constraint push_subscriptions_keys_length check (length(p256dh) between 20 and 256 and length(auth) between 8 and 256)
);
create index if not exists push_subscriptions_restaurant_user_idx on public.push_subscriptions(restaurant_id,user_id);
alter table public.push_subscriptions enable row level security;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
drop policy if exists push_subscriptions_select_self on public.push_subscriptions;
create policy push_subscriptions_select_self on public.push_subscriptions for select to authenticated
using (user_id = (select auth.uid()) and exists (
  select 1 from public.restaurant_members rm where rm.restaurant_id = push_subscriptions.restaurant_id and rm.user_id = (select auth.uid()) and rm.is_active
));
drop policy if exists push_subscriptions_insert_self on public.push_subscriptions;
create policy push_subscriptions_insert_self on public.push_subscriptions for insert to authenticated
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.restaurant_members rm where rm.restaurant_id = push_subscriptions.restaurant_id and rm.user_id = (select auth.uid()) and rm.is_active
));
drop policy if exists push_subscriptions_update_self on public.push_subscriptions;
create policy push_subscriptions_update_self on public.push_subscriptions for update to authenticated
using (user_id = (select auth.uid()) and exists (
  select 1 from public.restaurant_members rm where rm.restaurant_id = push_subscriptions.restaurant_id and rm.user_id = (select auth.uid()) and rm.is_active
))
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.restaurant_members rm where rm.restaurant_id = push_subscriptions.restaurant_id and rm.user_id = (select auth.uid()) and rm.is_active
));
drop policy if exists push_subscriptions_delete_self on public.push_subscriptions;
create policy push_subscriptions_delete_self on public.push_subscriptions for delete to authenticated
using (user_id = (select auth.uid()));

create or replace function public.tapmenu_get_push_secrets()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_role text; v_result jsonb;
begin
  v_role := current_setting('request.jwt.claim.role', true);
  if v_role is distinct from 'service_role' then raise exception 'service role required'; end if;
  select jsonb_object_agg(name, decrypted_secret) into v_result
  from vault.decrypted_secrets
  where name in ('tapmenu_vapid_private_key','tapmenu_vapid_public_key','tapmenu_vapid_subject','tapmenu_push_hook_secret');
  return coalesce(v_result, '{}'::jsonb);
end;
$$;
revoke all on function public.tapmenu_get_push_secrets() from public, anon, authenticated;
grant execute on function public.tapmenu_get_push_secrets() to service_role;

create or replace function tapmenu_private.dispatch_notification_push()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_hook_secret text;
begin
  select decrypted_secret into v_hook_secret from vault.decrypted_secrets
  where name = 'tapmenu_push_hook_secret' limit 1;
  if v_hook_secret is not null then
    perform net.http_post(
      url := 'https://xzagpzpnwiqsqlzziiak.supabase.co/functions/v1/tapmenu-push',
      headers := jsonb_build_object('Content-Type','application/json','x-tapmenu-hook-secret',v_hook_secret),
      body := jsonb_build_object('record',to_jsonb(new)),
      timeout_milliseconds := 5000
    );
  end if;
  return new;
end;
$$;
drop trigger if exists notifications_dispatch_push on public.notifications;
create trigger notifications_dispatch_push after insert on public.notifications
for each row execute function tapmenu_private.dispatch_notification_push();
