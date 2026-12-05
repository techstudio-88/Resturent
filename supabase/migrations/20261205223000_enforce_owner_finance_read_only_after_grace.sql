-- Enforce subscription expiry as a database write boundary.
-- Owner billing, payment review, subscriptions and platform audit remain writable.
create or replace function tapmenu_private.assert_restaurant_subscription_writable(p_restaurant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tenant_status text;
  sub_status text;
  period_end timestamptz;
begin
  if p_restaurant_id is null then
    raise exception 'Restaurant workspace is required.';
  end if;

  select r.status into tenant_status
  from public.restaurants r
  where r.id = p_restaurant_id
  for share;

  if not found then
    raise exception 'Restaurant workspace not found.';
  end if;
  if tenant_status is distinct from 'active' then
    raise exception 'This restaurant workspace is suspended or inactive. Operational changes are disabled.';
  end if;

  select s.status, s.current_period_end
    into sub_status, period_end
  from public.subscriptions s
  where s.restaurant_id = p_restaurant_id
  order by s.starts_at desc, s.created_at desc
  limit 1;

  if sub_status not in ('active','trialing')
     or period_end is null
     or period_end + interval '3 days' <= now() then
    raise exception 'Your subscription and 3-day grace period have ended. This workspace is read-only. Renew your plan from Subscription & Billing.';
  end if;
end;
$$;

revoke all on function tapmenu_private.assert_restaurant_subscription_writable(uuid) from public, anon, authenticated;

create or replace function tapmenu_private.guard_restaurant_subscription_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_tenant_id uuid;
  new_tenant_id uuid;
begin
  if tg_op in ('UPDATE','DELETE') then
    old_tenant_id := nullif(to_jsonb(old) ->> 'restaurant_id', '')::uuid;
    perform tapmenu_private.assert_restaurant_subscription_writable(old_tenant_id);
  end if;

  if tg_op in ('INSERT','UPDATE') then
    new_tenant_id := nullif(to_jsonb(new) ->> 'restaurant_id', '')::uuid;
    if tg_op = 'UPDATE' and old_tenant_id is distinct from new_tenant_id then
      raise exception 'Moving operational records between restaurant workspaces is not allowed.';
    end if;
    perform tapmenu_private.assert_restaurant_subscription_writable(new_tenant_id);
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function tapmenu_private.guard_restaurant_subscription_write() from public, anon, authenticated;

-- Automatically cover tenant-owned tables. Keep billing and platform recovery
-- paths available after expiry so owners can renew and admins can resolve issues.
do $$
declare v_table text;
begin
  for v_table in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r','p')
      and exists (
        select 1 from information_schema.columns col
        where col.table_schema = 'public'
          and col.table_name = c.relname
          and col.column_name = 'restaurant_id'
      )
      and c.relname not in (
        'subscriptions',
        'billing_payment_submissions',
        'platform_audit_logs',
        'notifications'
      )
    order by c.relname
  loop
    execute format('drop trigger if exists subscription_write_guard on public.%I', v_table);
    execute format(
      'create trigger subscription_write_guard before insert or update or delete on public.%I for each row execute function tapmenu_private.guard_restaurant_subscription_write()',
      v_table
    );
  end loop;
end;
$$;
