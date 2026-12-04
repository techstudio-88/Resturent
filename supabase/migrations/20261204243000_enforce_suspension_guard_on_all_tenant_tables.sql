-- Close suspension-guard coverage gaps for tenant-owned tables.
-- This is a forward migration: it does not run until explicitly applied to Supabase.
-- Attach the existing guard to every public base table with restaurant_id so newly
-- added tenant tables cannot silently fall outside suspension enforcement.
-- Billing, support and platform audit remain exempt by design.
do $$
declare
  v_table text;
begin
  for v_table in
    select c.relname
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
    order by c.relname
  loop
    execute format(
      'drop trigger if exists tenant_active_write_guard on public.%I',
      v_table
    );
    execute format(
      'create trigger tenant_active_write_guard
       before insert or update or delete on public.%I
       for each row execute function tapmenu_private.guard_active_restaurant_write()',
      v_table
    );
  end loop;
end;
$$;
