-- TapMenu cross-tenant negative SELECT tests (safe, read-only).
-- Run ONLY against a non-production/staging database with two disposable test tenants.
-- Replace the four UUIDs below with real, confirmed fixture identities.
-- USER_A must be an active owner/member of TENANT_A; USER_B of TENANT_B.
-- This tests signed-in authenticated access, never service_role (which bypasses RLS).

begin;
set local role authenticated;

do $tapmenu_tenant_isolation$
declare
  v_actor uuid;
  v_own_tenant uuid;
  v_other_tenant uuid;
  v_fixture record;
  v_table record;
  v_visible bigint;
  v_tested integer := 0;
begin
  for v_fixture in
    select *
    from (values
      ('11111111-1111-4111-8111-111111111111'::uuid,
       'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
       'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid),
      ('22222222-2222-4222-8222-222222222222'::uuid,
       'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid,
       'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid)
    ) as fixtures(actor_id, own_tenant_id, other_tenant_id)
  loop
    v_actor := v_fixture.actor_id;
    v_own_tenant := v_fixture.own_tenant_id;
    v_other_tenant := v_fixture.other_tenant_id;

    perform set_config('request.jwt.claim.sub', v_actor::text, true);
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub',v_actor,'role','authenticated','aud','authenticated')::text, true);

    if auth.uid() is distinct from v_actor then
      raise exception 'FAIL: auth.uid() did not resolve to fixture user %', v_actor;
    end if;

    if not exists (
      select 1 from public.restaurant_members rm
      where rm.user_id = v_actor
        and rm.restaurant_id = v_own_tenant
        and rm.is_active
    ) then
      raise exception 'FAIL: fixture user % is not an active member of own tenant %',
        v_actor, v_own_tenant;
    end if;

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

      if not has_table_privilege('authenticated',
        format('public.%I',v_table.relname), 'SELECT') then
        raise exception 'FAIL: authenticated role has no SELECT grant on public.%', v_table.relname;
      end if;

      execute format('select count(*) from public.%I where restaurant_id = $1',
        v_table.relname)
        into v_visible using v_other_tenant;

      if v_visible > 0 then
        raise exception 'FAIL: user % can read % row(s) from other tenant % in public.%',
          v_actor, v_visible, v_other_tenant, v_table.relname;
      end if;

      v_tested := v_tested + 1;
    end loop;
  end loop;

  if v_tested = 0 then
    raise exception 'FAIL: no restaurant_id tables were discovered; verify schema and fixtures';
  end if;

  raise notice 'PASS: bidirectional cross-tenant SELECT denied across % tenant/table checks',
    v_tested;
end
$tapmenu_tenant_isolation$;

rollback;

-- This harness verifies cross-tenant SELECT isolation and RLS/grants.
-- Write-negative tests must be added per table with disposable rows and known required
-- columns; do not assume arbitrary INSERT/UPDATE/DELETE payloads are valid for every table.
