-- Serialize platform-admin grants/revocations so concurrent revocations
-- cannot both pass the "last administrator" check.
create or replace function tapmenu_private.platform_manage_admin(
  p_email text,
  p_is_admin boolean,
  p_admin_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user_id uuid;
  target_email text;
  clean_email text := lower(trim(coalesce(p_email,'')));
  clean_note text := left(trim(coalesce(p_admin_note,'')),500);
  changed_count integer := 0;
  admin_count integer;
begin
  if not tapmenu_private.is_platform_admin() then
    raise exception 'Platform administrator access required.';
  end if;

  -- One transaction-scoped lock shared by every grant/revoke operation.
  perform pg_advisory_xact_lock(74192831, 204812);

  if clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid account email address.';
  end if;
  if p_is_admin is null then raise exception 'Choose whether to grant or revoke admin access.'; end if;
  if length(clean_note)<5 then raise exception 'An audit reason of at least 5 characters is required.'; end if;

  select u.id,u.email into target_user_id,target_email
  from auth.users u
  left join public.profiles p on p.id=u.id
  where lower(u.email)=clean_email
    and (
      not p_is_admin
      or (u.email_confirmed_at is not null and p.id is not null and p.disabled_at is null)
    )
  limit 1;

  if target_user_id is null then
    raise exception 'No active account with the required verified email address was found.';
  end if;

  if p_is_admin then
    insert into tapmenu_private.platform_admins(user_id,created_at,created_by)
    values(target_user_id,now(),auth.uid())
    on conflict(user_id) do nothing;
    get diagnostics changed_count = row_count;
    if changed_count>0 then
      insert into public.platform_audit_logs(actor_user_id,action,target_type,target_id,metadata)
      values(auth.uid(),'platform_admin.access_granted','platform_admin',target_user_id::text,
        jsonb_build_object('email',target_email,'admin_note',clean_note));
    end if;
  else
    if target_user_id=auth.uid() then
      raise exception 'You cannot revoke your own platform administrator access.';
    end if;
    select count(*) into admin_count from tapmenu_private.platform_admins;
    if admin_count<=1 then raise exception 'The last platform administrator cannot be removed.'; end if;
    delete from tapmenu_private.platform_admins where user_id=target_user_id;
    get diagnostics changed_count = row_count;
    if changed_count>0 then
      insert into public.platform_audit_logs(actor_user_id,action,target_type,target_id,metadata)
      values(auth.uid(),'platform_admin.access_revoked','platform_admin',target_user_id::text,
        jsonb_build_object('email',target_email,'admin_note',clean_note));
    end if;
  end if;

  return jsonb_build_object('ok',true,'email',target_email,'is_admin',p_is_admin,'changed',changed_count>0);
end;
$$;
revoke all on function tapmenu_private.platform_manage_admin(text,boolean,text) from public,anon;
grant execute on function tapmenu_private.platform_manage_admin(text,boolean,text) to authenticated;

create or replace function public.platform_manage_admin(p_email text,p_is_admin boolean,p_admin_note text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select tapmenu_private.platform_manage_admin(p_email,p_is_admin,p_admin_note); $$;
revoke all on function public.platform_manage_admin(text,boolean,text) from public,anon;
grant execute on function public.platform_manage_admin(text,boolean,text) to authenticated;
