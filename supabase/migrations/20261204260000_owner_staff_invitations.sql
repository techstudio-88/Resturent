-- Owner-controlled, email-bound staff invitations. Tokens are random UUIDs; only their MD5 digest is stored.
create table if not exists public.restaurant_invitations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  email text not null,
  role text not null check (role in ('manager','kitchen','waiter','cashier')),
  token_hash text not null unique,
  invited_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id)
);
create index if not exists restaurant_invitations_pending_email_idx
  on public.restaurant_invitations (restaurant_id, lower(email), expires_at)
  where accepted_at is null;
alter table public.restaurant_invitations enable row level security;
revoke all on public.restaurant_invitations from anon, authenticated;

create or replace function tapmenu_private.create_restaurant_invitation(
  p_restaurant_id uuid, p_email text, p_role text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid()); clean_email text := lower(trim(coalesce(p_email,''))); invite_token uuid := gen_random_uuid(); invite_id uuid;
begin
  if caller is null then raise exception 'Sign in is required.'; end if;
  if not exists(select 1 from public.restaurant_members where restaurant_id=p_restaurant_id and user_id=caller and role='owner' and is_active) then
    raise exception 'Only the active restaurant owner can invite staff.';
  end if;
  if clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid staff email address.'; end if;
  if p_role not in ('manager','kitchen','waiter','cashier') then raise exception 'Unsupported staff role.'; end if;
  if exists(select 1 from public.restaurant_members rm join auth.users u on u.id=rm.user_id where rm.restaurant_id=p_restaurant_id and lower(u.email)=clean_email and rm.is_active) then
    raise exception 'This person already has active access to this workspace.';
  end if;
  delete from public.restaurant_invitations where restaurant_id=p_restaurant_id and lower(email)=clean_email and accepted_at is null;
  insert into public.restaurant_invitations(restaurant_id,email,role,token_hash,invited_by)
  values(p_restaurant_id,clean_email,p_role,md5(invite_token::text),caller) returning id into invite_id;
  insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
  values(caller,p_restaurant_id,'team.invitation_created','restaurant_invitation',invite_id::text,jsonb_build_object('email',clean_email,'role',p_role));
  return jsonb_build_object('ok',true,'token',invite_token::text,'expires_at',now()+interval '7 days');
end;
$$;

create or replace function tapmenu_private.accept_restaurant_invitation(p_token text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid()); caller_email text := lower(coalesce((select auth.jwt())->>'email','')); invite public.restaurant_invitations%rowtype;
begin
  if caller is null or caller_email='' then raise exception 'Sign in with the invited email address first.'; end if;
  select * into invite from public.restaurant_invitations where token_hash=md5(trim(coalesce(p_token,''))) for update;
  if not found then raise exception 'Invitation link is invalid.'; end if;
  if invite.accepted_at is not null then raise exception 'This invitation has already been used.'; end if;
  if invite.expires_at<=now() then raise exception 'This invitation has expired. Ask the owner for a new link.'; end if;
  if invite.email<>caller_email then raise exception 'Sign in with the email address this invitation was sent to.'; end if;
  if exists(select 1 from public.restaurant_members where restaurant_id=invite.restaurant_id and user_id=caller) then
    raise exception 'You already belong to this workspace.';
  end if;
  insert into public.restaurant_members(restaurant_id,user_id,role,is_active)
  values(invite.restaurant_id,caller,invite.role,true);
  update public.restaurant_invitations set accepted_at=now(),accepted_by=caller where id=invite.id;
  insert into public.platform_audit_logs(actor_user_id,restaurant_id,action,target_type,target_id,metadata)
  values(caller,invite.restaurant_id,'team.invitation_accepted','restaurant_member',caller::text,jsonb_build_object('role',invite.role,'invitation_id',invite.id));
  return jsonb_build_object('ok',true,'restaurant_id',invite.restaurant_id,'role',invite.role);
end;
$$;

create or replace function public.create_restaurant_invitation(p_restaurant_id uuid,p_email text,p_role text)
returns jsonb language sql security invoker set search_path = '' as $$
  select tapmenu_private.create_restaurant_invitation(p_restaurant_id,p_email,p_role);
$$;
create or replace function public.accept_restaurant_invitation(p_token text)
returns jsonb language sql security invoker set search_path = '' as $$
  select tapmenu_private.accept_restaurant_invitation(p_token);
$$;
revoke all on function tapmenu_private.create_restaurant_invitation(uuid,text,text) from public,anon;
revoke all on function tapmenu_private.accept_restaurant_invitation(text) from public,anon;
revoke all on function public.create_restaurant_invitation(uuid,text,text) from public,anon;
revoke all on function public.accept_restaurant_invitation(text) from public,anon;
grant execute on function public.create_restaurant_invitation(uuid,text,text) to authenticated;
grant execute on function public.accept_restaurant_invitation(text) to authenticated;
