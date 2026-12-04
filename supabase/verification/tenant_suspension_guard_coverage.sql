-- Read-only suspension guard coverage verification.
-- Run after migrations in a staging database. No rows are changed.
-- Fails if any public base table with restaurant_id (except the explicit billing,
-- support and platform-audit exemptions) lacks an enabled suspension write trigger.
do $$
declare
  v_missing text;
begin
  select string_agg(c.relname, ', ' order by c.relname)
    into v_missing
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r','p')
    and exists (
      select 1
      from information_schema.columns col
      where col.table_schema = 'public'
        and col.table_name = c.relname
        and col.column_name = 'restaurant_id'
    )
    and c.relname not in (
      'subscriptions',
      'billing_payment_submissions',
      'support_requests',
      'platform_audit_logs'
    )
    and not exists (
      select 1
      from pg_trigger t
      where t.tgrelid = c.oid
        and not t.tgisinternal
        and t.tgname = 'tenant_active_write_guard'
        and t.tgenabled in ('O','A')
    );

  if v_missing is not null then
    raise exception 'FAIL: suspension write guard missing/disabled on: %', v_missing;
  end if;
end;
$$;

-- Inventory of intentional exclusions; review that each remains protected by its
-- own narrowly-scoped RLS policies/RPCs.
select c.relname as exempt_table,
       exists (
         select 1 from pg_trigger t
         where t.tgrelid = c.oid
           and not t.tgisinternal
           and t.tgname = 'tenant_active_write_guard'
       ) as has_suspension_guard
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r','p')
  and c.relname in (
    'subscriptions',
    'billing_payment_submissions',
    'support_requests',
    'platform_audit_logs'
  )
order by c.relname;
