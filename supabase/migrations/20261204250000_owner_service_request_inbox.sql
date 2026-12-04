-- Owner/staff access for guest table assistance, plus a narrowly scoped status RPC.
-- Guest creation remains exclusively through the existing create_public_assistance RPC.
do $$
begin
  if to_regprocedure('public.get_my_tapmenu_context()') is not null then
    execute 'revoke all on function public.get_my_tapmenu_context() from public, anon';
    execute 'grant execute on function public.get_my_tapmenu_context() to authenticated';
  end if;
end $$;

alter table public.assistance_requests enable row level security;
revoke all on public.assistance_requests from anon, authenticated;
grant select on public.assistance_requests to authenticated;

drop policy if exists assistance_requests_staff_read on public.assistance_requests;
create policy assistance_requests_staff_read on public.assistance_requests
for select to authenticated
using (exists (
  select 1 from public.restaurant_members rm
  where rm.restaurant_id = assistance_requests.restaurant_id
    and rm.user_id = (select auth.uid())
    and rm.is_active = true
    and rm.role in ('owner','manager','waiter')
));

create or replace function public.staff_resolve_assistance_request(
  p_request_id uuid,
  p_resolved boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.assistance_requests%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in is required.'; end if;

  select ar.* into v_request
  from public.assistance_requests ar
  join public.restaurant_members rm
    on rm.restaurant_id = ar.restaurant_id
   and rm.user_id = (select auth.uid())
   and rm.is_active = true
   and rm.role in ('owner','manager','waiter')
  where ar.id = p_request_id
  for update of ar;

  if v_request.id is null then raise exception 'Request not found or access denied.'; end if;

  update public.assistance_requests
  set status = case when coalesce(p_resolved,true) then 'resolved' else 'open' end,
      resolved_at = case when coalesce(p_resolved,true) then now() else null end
  where id = v_request.id
  returning * into v_request;

  return jsonb_build_object('ok',true,'request_id',v_request.id,'status',v_request.status);
end;
$$;

revoke all on function public.staff_resolve_assistance_request(uuid,boolean) from public, anon, authenticated;
grant execute on function public.staff_resolve_assistance_request(uuid,boolean) to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='assistance_requests') then
    alter publication supabase_realtime add table public.assistance_requests;
  end if;
end $$;
alter table public.assistance_requests replica identity full;

-- Active NFC card tokens are provisioned by authorized workspace managers and
-- embedded only in the printed guest QR URL. Guest writes still go through the
-- SECURITY DEFINER RPC, never direct table access.
alter table public.nfc_cards enable row level security;
revoke all on public.nfc_cards from anon, authenticated;
grant select, insert, update on public.nfc_cards to authenticated;
drop policy if exists nfc_cards_staff_read on public.nfc_cards;
create policy nfc_cards_staff_read on public.nfc_cards
for select to authenticated using (exists (
  select 1 from public.restaurant_members rm
  where rm.restaurant_id = nfc_cards.restaurant_id
    and rm.user_id = (select auth.uid())
    and rm.is_active = true
    and rm.role in ('owner','manager')
));
drop policy if exists nfc_cards_manager_insert on public.nfc_cards;
create policy nfc_cards_manager_insert on public.nfc_cards
for insert to authenticated with check (exists (
  select 1 from public.restaurant_members rm
  where rm.restaurant_id = nfc_cards.restaurant_id
    and rm.user_id = (select auth.uid())
    and rm.is_active = true
    and rm.role in ('owner','manager')
));
drop policy if exists nfc_cards_manager_update on public.nfc_cards;
create policy nfc_cards_manager_update on public.nfc_cards
for update to authenticated using (exists (
  select 1 from public.restaurant_members rm
  where rm.restaurant_id = nfc_cards.restaurant_id
    and rm.user_id = (select auth.uid())
    and rm.is_active = true
    and rm.role in ('owner','manager')
)) with check (exists (
  select 1 from public.restaurant_members rm
  where rm.restaurant_id = nfc_cards.restaurant_id
    and rm.user_id = (select auth.uid())
    and rm.is_active = true
    and rm.role in ('owner','manager')
));

do $$
begin
  if to_regprocedure('public.create_public_assistance(text,text,text,text,text)') is not null then
    execute 'revoke all on function public.create_public_assistance(text,text,text,text,text) from public';
    execute 'grant execute on function public.create_public_assistance(text,text,text,text,text) to anon, authenticated';
  end if;
end $$;
