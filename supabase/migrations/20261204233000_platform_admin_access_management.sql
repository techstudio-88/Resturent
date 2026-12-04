-- Audited platform administrator directory and access management.
-- The existing platform_admins table is the source of truth used by is_platform_admin().
alter table tapmenu_private.platform_admins
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid references auth.users(id) on delete set null;

create unique index if not exists platform_admins_user_id_uidx
  on tapmenu_private.platform_admins(user_id);

create or replace function tapmenu_private.platform_list_admins()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare result jsonb;
begin
  if not tapmenu_private.is_platform_admin() then
    raise exception 'Platform administrator access required.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id',pa.user_id,
    'email',u.email,
    'email_verified',u.email_confirmed_at is not null,
    'account_enabled',coalesce(p.id is not null and p.disabled_at is null,false),
    'created_at',pa.created_at,
    'created_by',pa.created_by
  ) order by pa.created_at asc),'[]'::jsonb)
  into result
  from tapmenu_private.platform_admins pa
  left join auth.users u on u.id=pa.user_id
  left join public.profiles p on p.id=pa.user_id;
  return result;
end;
$$;
revoke all on function tapmenu_private.platform_list_admins() from public,anon;
grant execute on function tapmenu_private.platform_list_admins() to authenticated;

create or replace function public.platform_list_admins()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select tapmenu_private.platform_list_admins(); $$;
revoke all on function public.platform_list_admins() from public,anon;
grant execute on function public.platform_list_admins() to authenticated;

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
    raise exception 'No active account with a verified email address was found. The user must sign up and verify their email first.';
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
