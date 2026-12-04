-- Repair public RPC exposure for PostgREST after the platform/admin and service inbox migrations.
-- The private implementations must already exist; fail safely rather than create permissive fallbacks.
do $$
begin
  if to_regprocedure('tapmenu_private.platform_list_admins()') is null then
    raise exception 'Prerequisite migration 20261204233000_platform_admin_access_management.sql is missing.';
  end if;
  if to_regprocedure('tapmenu_private.platform_manage_admin(text,boolean,text)') is null then
    raise exception 'Platform admin management implementation is missing.';
  end if;
  if to_regprocedure('tapmenu_private.platform_set_restaurant_status(uuid,text,text)') is null then
    raise exception 'Prerequisite migration 20261204232000_platform_restaurant_status_controls.sql is missing.';
  end if;
end $$;

create or replace function public.platform_list_admins()
returns jsonb language sql stable security invoker set search_path=''
as $$ select tapmenu_private.platform_list_admins(); $$;
revoke all on function public.platform_list_admins() from public,anon;
grant execute on function public.platform_list_admins() to authenticated;

create or replace function public.platform_manage_admin(p_email text,p_is_admin boolean,p_admin_note text)
returns jsonb language sql security invoker set search_path=''
as $$ select tapmenu_private.platform_manage_admin(p_email,p_is_admin,p_admin_note); $$;
revoke all on function public.platform_manage_admin(text,boolean,text) from public,anon;
grant execute on function public.platform_manage_admin(text,boolean,text) to authenticated;

create or replace function public.platform_set_restaurant_status(p_restaurant_id uuid,p_status text,p_admin_note text)
returns jsonb language sql security invoker set search_path=''
as $$ select tapmenu_private.platform_set_restaurant_status(p_restaurant_id,p_status,p_admin_note); $$;
revoke all on function public.platform_set_restaurant_status(uuid,text,text) from public,anon;
grant execute on function public.platform_set_restaurant_status(uuid,text,text) to authenticated;

create or replace function public.staff_resolve_assistance_request(p_request_id uuid,p_resolved boolean default true)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_request public.assistance_requests%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in is required.'; end if;
 select ar.* into v_request from public.assistance_requests ar
 join public.restaurant_members rm on rm.restaurant_id=ar.restaurant_id
  and rm.user_id=(select auth.uid()) and rm.is_active=true
  and rm.role in ('owner','manager','waiter')
 where ar.id=p_request_id for update of ar;
 if v_request.id is null then raise exception 'Request not found or access denied.'; end if;
 update public.assistance_requests
 set status=case when coalesce(p_resolved,true) then 'resolved' else 'open' end,
     resolved_at=case when coalesce(p_resolved,true) then now() else null end
 where id=v_request.id returning * into v_request;
 return jsonb_build_object('ok',true,'request_id',v_request.id,'status',v_request.status);
end; $$;
revoke all on function public.staff_resolve_assistance_request(uuid,boolean) from public,anon,authenticated;
grant execute on function public.staff_resolve_assistance_request(uuid,boolean) to authenticated;

-- SECURITY INVOKER public wrappers call tightly scoped private functions.
grant usage on schema tapmenu_private to authenticated;

notify pgrst, 'reload schema';
