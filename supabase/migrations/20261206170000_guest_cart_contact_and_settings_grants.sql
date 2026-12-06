-- Guest checkout contact details and owner-only restaurant settings updates.
alter table public.restaurants add column if not exists guest_contact_updated_at timestamptz;
grant update on public.restaurants to authenticated;
grant update on public.restaurant_settings to authenticated;

alter table public.orders add column if not exists customer_name text;
alter table public.orders add column if not exists customer_phone text;
alter table public.orders add column if not exists whatsapp_bill_consent boolean not null default false;

-- Keep the privileged writer in the private schema. The public RPC is invoker-only.
create or replace function tapmenu_private.save_guest_order_contact_impl(
  p_public_token text,
  p_customer_name text,
  p_customer_phone text,
  p_whatsapp_bill_consent boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id uuid;
begin
  if coalesce(p_public_token,'') !~ '^[a-f0-9]{48}$' then
    raise exception 'Invalid order link';
  end if;
  if length(trim(coalesce(p_customer_name,''))) not between 2 and 80 then
    raise exception 'Enter a valid customer name';
  end if;
  if coalesce(p_customer_phone,'') !~ '^\\+[1-9][0-9]{7,14}$' then
    raise exception 'Enter a valid WhatsApp number with country code';
  end if;

  update public.orders
  set customer_name=left(trim(p_customer_name),80),
      customer_phone=p_customer_phone,
      whatsapp_bill_consent=coalesce(p_whatsapp_bill_consent,false),
      updated_at=now()
  where public_token=p_public_token
    and status not in ('cancelled','rejected','expired')
  returning id into v_order_id;

  if v_order_id is null then
    raise exception 'Order not found or no longer editable';
  end if;
  return jsonb_build_object('ok',true);
end;
$function$;

revoke all on function public.save_guest_order_contact(text,text,text,boolean) from public,anon,authenticated;
drop function if exists public.save_guest_order_contact(text,text,text,boolean);
grant usage on schema tapmenu_private to anon,authenticated;
revoke all on function tapmenu_private.save_guest_order_contact_impl(text,text,text,boolean) from public;
grant execute on function tapmenu_private.save_guest_order_contact_impl(text,text,text,boolean) to anon,authenticated;

create function public.save_guest_order_contact(
  p_public_token text,
  p_customer_name text,
  p_customer_phone text,
  p_whatsapp_bill_consent boolean default false
) returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select tapmenu_private.save_guest_order_contact_impl(
    p_public_token,p_customer_name,p_customer_phone,p_whatsapp_bill_consent
  );
$function$;
revoke all on function public.save_guest_order_contact(text,text,text,boolean) from public;
grant execute on function public.save_guest_order_contact(text,text,text,boolean) to anon,authenticated;
