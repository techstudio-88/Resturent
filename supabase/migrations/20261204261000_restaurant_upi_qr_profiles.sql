-- Restaurant-specific UPI details are isolated by restaurant and exposed only through a narrow public RPC.
create table if not exists public.restaurant_payment_profiles (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  upi_id text,
  qr_image_url text,
  payment_instructions text not null default 'Scan the restaurant QR or pay to its UPI ID. Show the payment confirmation to staff.',
  updated_at timestamptz not null default now(),
  constraint restaurant_payment_profiles_upi_length check (upi_id is null or length(upi_id)<=120),
  constraint restaurant_payment_profiles_qr_https check (qr_image_url is null or qr_image_url ~ '^https://')
);
alter table public.restaurant_payment_profiles enable row level security;
revoke all on public.restaurant_payment_profiles from anon,authenticated;

create or replace function public.owner_save_restaurant_payment_profile(
  p_restaurant_id uuid,p_upi_id text,p_qr_image_url text,p_payment_instructions text
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare caller uuid := (select auth.uid()); clean_upi text := nullif(trim(coalesce(p_upi_id,'')),''); clean_qr text := nullif(trim(coalesce(p_qr_image_url,'')),'');
begin
 if caller is null then raise exception 'Sign in is required.'; end if;
 if not exists(select 1 from public.restaurant_members where restaurant_id=p_restaurant_id and user_id=caller and role='owner' and is_active) then raise exception 'Only the active restaurant owner can configure payment details.'; end if;
 if clean_upi is not null and clean_upi !~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9]{2,40}$' then raise exception 'Enter a valid UPI ID, for example name@bank.'; end if;
 if clean_qr is not null and clean_qr !~ '^https://' then raise exception 'QR image URL must use HTTPS.'; end if;
 insert into public.restaurant_payment_profiles(restaurant_id,upi_id,qr_image_url,payment_instructions,updated_at)
 values(p_restaurant_id,clean_upi,clean_qr,left(trim(coalesce(p_payment_instructions,'')),500),now())
 on conflict(restaurant_id) do update set upi_id=excluded.upi_id,qr_image_url=excluded.qr_image_url,payment_instructions=excluded.payment_instructions,updated_at=now();
 return jsonb_build_object('ok',true);
end; $$;

create or replace function public.get_public_restaurant_payment_profile(p_slug text)
returns jsonb language sql stable security definer set search_path=''
as $$
 select case when coalesce(rs.payment_methods->>'upi','false')='true'
   then jsonb_build_object('upi_id',pp.upi_id,'qr_image_url',pp.qr_image_url,'payment_instructions',pp.payment_instructions)
   else jsonb_build_object('upi_id',null,'qr_image_url',null,'payment_instructions',null) end
 from public.restaurants r
 join public.restaurant_settings rs on rs.restaurant_id=r.id
 left join public.restaurant_payment_profiles pp on pp.restaurant_id=r.id
 where r.slug=p_slug and r.status='active'
 limit 1;
$$;
revoke all on function public.owner_save_restaurant_payment_profile(uuid,text,text,text) from public,anon;
revoke all on function public.get_public_restaurant_payment_profile(text) from public;
grant execute on function public.owner_save_restaurant_payment_profile(uuid,text,text,text) to authenticated;
grant execute on function public.get_public_restaurant_payment_profile(text) to anon,authenticated;
