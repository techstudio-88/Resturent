-- TapMenu cross-tenant negative SELECT tests (safe, read-only).
-- Run ONLY against a non-production/staging database with two disposable test tenants.
-- Replace all four UUID placeholders below before running.
-- Preconditions: USER_A owns TENANT_A; USER_B owns TENANT_B; both accounts are confirmed.
-- This tests the authenticated Data API role, not the postgres/service_role bypass path.

begin;

select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aud":"authenticated"}', true);

-- Run as the same role used by signed-in restaurant owners.
set local role authenticated;

do $tapmenu_tenant_isolation$
declare
  v_user_a constant uuid := '11111111-1111-4111-8111-111111111111';
  v_tenant_a constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_tenant_b constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_table record;
  v_visible bigint;
  v_tested integer := 0;
begin
  if auth.uid() is distinct from v_user_a then
    raise exception 'FAIL: auth.uid() did not resolve to USER_A; check JWT test claims';
  end if;

  if not exists (
    select 1 from public.restaurant_members rm
    where rm.user_id = v_user_a and rm.restaurant_id = v_tenant_a and rm.is_active
  ) then
    raise exception 'FAIL: USER_A is not an active member of TENANT_A';
  end if;

  -- Every public table carrying restaurant_id must have RLS enabled.
  for v_table in
    select c.relname, c.relrowsecurity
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
    order by c.relname
  loop
    if not v_table.relrowsecurity then
      raise exception 'FAIL: RLS is disabled on public.%', v_table.relname;
    end if;

    if not has_table_privilege('authenticated', format('public.%I',v_table.relname), 'SELECT') then
      raise exception 'FAIL: authenticated role has no SELECT grant on public.%', v_table.relname;
    end if;

    execute format('select count(*) from public.%I where restaurant_id = $1', v_table.relname)
      into v_visible using v_tenant_b;

    if v_visible > 0 then
      raise exception 'FAIL: USER_A can read % row(s) belonging to TENANT_B from public.%',
        v_visible, v_table.relname;
    end if;

    v_tested := v_tested + 1;
  end loop;

  if v_tested = 0 then
    raise exception 'FAIL: no restaurant_id tables were discovered; verify schema and test fixture';
  end if;

  raise notice 'PASS: cross-tenant SELECT denied across % restaurant_id tables for USER_A', v_tested;
end
$tapmenu_tenant_isolation$;

rollback;

-- Repeat after changing USER_A/TENANT_A in both JWT claims and the DO block to USER_B/TENANT_B.
-- Then add targeted write-negative tests per table using disposable fixture rows and known required columns.
-- Never use service_role for these checks: it bypasses RLS and invalidates the test.
