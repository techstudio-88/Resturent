-- Guest-to-staff service requests (waiter, bill, assistance, water, cutlery).
-- Guests can create requests only for a valid active table QR. Staff actions require
-- an active restaurant membership and are audited. No anonymous read access is granted.
create table if not exists public.guest_service_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid not null references public.tables(id) on delete cascade,
  branch_id uuid,
  request_type text not null check (request_type in ('waiter','bill','assistance','water','cutlery')),
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending','acknowledged','completed','cancelled')),
  client_request_key uuid,
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  completed_at timestamptz,
  handled_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint guest_service_requests_table_tenant_fk
    foreign key (table_id, restaurant_id)
    references public.tables(id, restaurant_id) on delete cascade
);

create index if not exists guest_service_requests_restaurant_status_created_idx
  on public.guest_service_requests(restaurant_id, status, created_at desc);
create index if not exists guest_service_requests_table_created_idx
  on public.guest_service_requests(table_id, created_at desc);
create unique index if not exists guest_service_requests_client_key_uidx
  on public.guest_service_requests(table_id, client_request_key)
  where client_request_key is not null;
create unique index if not exists guest_service_requests_one_open_type_uidx
  on public.guest_service_requests(table_id, request_type)
  where status in ('pending','acknowledged');

alter table public.guest_service_requests enable row level security;
revoke all on public.guest_service_requests from anon, authenticated;
grant select on public.guest_service_requests to authenticated;

drop policy if exists guest_service_requests_staff_read on public.guest_service_requests;
create policy guest_service_requests_staff_read
on public.guest_service_requests for select to authenticated
using (
  exists (
    select 1 from public.restaurant_members rm
    where rm.restaurant_id = guest_service_requests.restaurant_id
      and rm.user_id = (select auth.uid())
      and rm.is_active = true
      and rm.role in ('owner','manager','waiter')
  )
);

-- Reuse the database-level suspended-tenant guard already installed by the
-- operational-write migration; attach it explicitly for this newly added table.
drop trigger if exists tenant_active_write_guard on public.guest_service_requests;
create trigger tenant_active_write_guard
before insert or update or delete on public.guest_service_requests
for each row execute function tapmenu_private.guard_active_restaurant_write();

create or replace function public.create_guest_service_request(
  p_slug text,
  p_table_code text,
  p_request_type text,
  p_note text default '',
  p_client_key uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restaurant public.restaurants%rowtype;
  v_table public.tables%rowtype;
  v_request public.guest_service_requests%rowtype;
  v_type text := lower(trim(coalesce(p_request_type,'')));
  v_note text := left(trim(coalesce(p_note,'')),300);
begin
  if v_type not in ('waiter','bill','assistance','water','cutlery') then
    raise exception 'Unsupported service request type.';
  end if;
  if trim(coalesce(p_slug,'')) = '' or trim(coalesce(p_table_code,'')) = '' then
    raise exception 'A valid restaurant and table QR are required.';
  end if;

  select * into v_restaurant
  from public.restaurants r
  where r.slug = trim(p_slug)
  limit 1;

  if v_restaurant.id is null or v_restaurant.status is distinct from 'active' then
    raise exception 'This restaurant is not currently accepting service requests.';
  end if;

  select * into v_table
  from public.tables t
  where t.restaurant_id = v_restaurant.id
    and upper(t.code) = upper(trim(p_table_code))
    and t.active = true
  limit 1;

  if v_table.id is null then
    raise exception 'This table QR is inactive or invalid.';
  end if;

  if p_client_key is not null then
    select * into v_request from public.guest_service_requests
    where table_id = v_table.id and client_request_key = p_client_key
    limit 1;
    if v_request.id is not null then
      return jsonb_build_object('ok',true,'request_id',v_request.id,'status',v_request.status,'duplicate',true);
    end if;
  end if;

  -- Repeated taps on the same open request are idempotent and do not spam staff.
  select * into v_request from public.guest_service_requests
  where table_id = v_table.id and request_type = v_type
    and status in ('pending','acknowledged')
  order by created_at desc limit 1;
  if v_request.id is not null then
    return jsonb_build_object('ok',true,'request_id',v_request.id,'status',v_request.status,'duplicate',true);
  end if;

  insert into public.guest_service_requests
    (restaurant_id,table_id,branch_id,request_type,note,client_request_key)
  values
    (v_restaurant.id,v_table.id,v_table.branch_id,v_type,v_note,p_client_key)
  returning * into v_request;

  return jsonb_build_object('ok',true,'request_id',v_request.id,'status',v_request.status,'duplicate',false);
end;
$$;

create or replace function public.update_guest_service_request(
  p_request_id uuid,
  p_status text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.guest_service_requests%rowtype;
  v_role text;
  v_next text := lower(trim(coalesce(p_status,'')));
begin
  if auth.uid() is null then raise exception 'Sign in is required.'; end if;
  if v_next not in ('acknowledged','completed','cancelled') then
    raise exception 'Unsupported service request status.';
  end if;

  select g.* into v_request
  from public.guest_service_requests g
  join public.restaurant_members rm
    on rm.restaurant_id = g.restaurant_id
   and rm.user_id = (select auth.uid())
   and rm.is_active = true
   and rm.role in ('owner','manager','waiter')
  where g.id = p_request_id
  for update of g;

  if v_request.id is null then raise exception 'Service request not found or access denied.'; end if;
  if v_request.status in ('completed','cancelled') then
    raise exception 'This service request is already closed.';
  end if;

  update public.guest_service_requests
  set status = v_next,
      acknowledged_at = case when v_next = 'acknowledged' then coalesce(acknowledged_at,now()) else acknowledged_at end,
      completed_at = case when v_next = 'completed' then now() else completed_at end,
      handled_by = auth.uid(),
      updated_at = now()
  where id = v_request.id
  returning * into v_request;

  insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
  values(auth.uid(),v_request.restaurant_id,'guest_service_request.'||v_next,'guest_service_request',v_request.id::text,
    jsonb_build_object('table_id',v_request.table_id,'request_type',v_request.request_type));

  return jsonb_build_object('ok',true,'request_id',v_request.id,'status',v_request.status);
end;
$$;

revoke execute on function public.create_guest_service_request(text,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.create_guest_service_request(text,text,text,text,uuid) to anon, authenticated;
revoke execute on function public.update_guest_service_request(uuid,text) from public, anon, authenticated;
grant execute on function public.update_guest_service_request(uuid,text) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public'
      and tablename='guest_service_requests'
  ) then
    alter publication supabase_realtime add table public.guest_service_requests;
  end if;
end;
$$;
alter table public.guest_service_requests replica identity full;
