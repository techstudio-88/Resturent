-- Owner-managed Google Review link and guest-facing order completion experience.
alter table public.restaurants
  add column if not exists google_review_url text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.restaurants'::regclass
      and conname = 'restaurants_google_review_url_https'
  ) then
    alter table public.restaurants
      add constraint restaurants_google_review_url_https
      check (
        google_review_url is null
        or (
          char_length(google_review_url) <= 2048
          and google_review_url ~* '^https://[^[:space:]]+$'
        )
      ) not valid;
  end if;
end
$$;

alter table public.restaurants
  validate constraint restaurants_google_review_url_https;

-- Guest push alerts are explicitly disabled; staff alerts remain in the lifecycle trigger.
revoke all on function public.register_guest_order_push(text,text,text,text,text)
  from public, anon, authenticated;

-- Reveal the tenant-configured review URL only after this order is actually completed.
create or replace function public.get_guest_order_status(p_public_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
 select jsonb_build_object(
  'order',jsonb_build_object(
   'id',o.id,'order_no',o.order_no,'status',o.status,'payment_status',o.payment_status,
   'total_paise',o.total_paise,'currency',o.currency,'payment_method',o.payment_method,'table_code',o.table_code,
   'notes',o.notes,'confirmation_expires_at',o.confirmation_expires_at,'confirmed_at',o.confirmed_at,
   'created_at',o.created_at,'updated_at',o.updated_at,'public_token',o.public_token,
   'items',(select coalesce(jsonb_agg(jsonb_build_object(
     'id',oi.id,'name',oi.name_snapshot,'quantity',oi.quantity,
     'unit_price_paise',oi.unit_price_paise,'line_total_paise',oi.line_total_paise,'instructions',oi.instructions,
     'status',coalesce((select max(k.status) from public.kitchen_order_items k where k.order_item_id=oi.id),'placed')
   )),'[]'::jsonb) from public.order_items oi where oi.order_id=o.id)
  ),
  'feedback',(select jsonb_build_object('rating',f.rating,'comment',f.comment)
    from public.customer_feedback f where f.order_id=o.id limit 1),
  'restaurant',(select jsonb_build_object(
    'name',r.name,'slug',r.slug,'primary_color',r.primary_color,
    'accent_color',r.accent_color,'logo_asset_id',r.logo_asset_id,
    'google_review_url',case when o.status='completed' then r.google_review_url else null end
  ) from public.restaurants r where r.id=o.restaurant_id)
 )
 from public.orders o
 where o.public_token=p_public_token
$function$;
