CREATE OR REPLACE FUNCTION public.place_guest_order(p_slug text, p_client_key text, p_items jsonb, p_payment_method text DEFAULT 'cash'::text, p_table_code text DEFAULT ''::text, p_language text DEFAULT 'en'::text, p_notes text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 r public.restaurants%rowtype;
 s public.restaurant_settings%rowtype;
 table_ctx jsonb;
 v_table_id uuid;
 v_branch_id uuid;
 v_table_code text;
 v_order_id uuid;
 v_public_token text;
 v_order_no bigint;
 v_subtotal bigint:=0;
 v_discount bigint:=0;
 v_tax bigint:=0;
 v_service bigint:=0;
 v_fees bigint:=0;
 v_total bigint:=0;
 v_item_json jsonb;
 v_item public.menu_items%rowtype;
 v_variant public.menu_item_variants%rowtype;
 v_qty integer;
 v_unit bigint;
 v_line bigint;
 v_order_item_id uuid;
 v_option_json jsonb;
 v_option public.customization_options%rowtype;
 v_option_sum bigint;
 v_station_id uuid;
 v_station_name text;
 v_group public.customization_groups%rowtype;
 v_group_count integer;
 v_total_options integer;
 v_valid_options integer;
 v_settings_methods jsonb;
 v_status text;
begin
 if length(coalesce(p_client_key,'')) not between 8 and 120 then raise exception 'Invalid client key'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 30 then raise exception 'Invalid order items'; end if;
 if p_payment_method not in ('cash','upi','card') then raise exception 'Unsupported payment method'; end if;

 select * into r from public.restaurants where slug=lower(trim(p_slug)) and status='active';
 if not found then raise exception 'Restaurant unavailable'; end if;
 select * into s from public.restaurant_settings where restaurant_id=r.id;
 if not found then raise exception 'Restaurant settings unavailable'; end if;
 if not coalesce(s.ordering_enabled,true) and not exists(
  select 1 from public.restaurant_members rm where rm.restaurant_id=r.id
   and rm.user_id=(select auth.uid()) and rm.is_active and rm.role in ('owner','manager','waiter')
 ) then raise exception 'Online ordering is disabled'; end if;
 v_settings_methods:=coalesce(s.payment_methods,'{"cash":true,"upi":true,"card":false}'::jsonb);
 if not coalesce((v_settings_methods->>p_payment_method)::boolean,false) and not exists(
  select 1 from public.restaurant_members rm where rm.restaurant_id=r.id
   and rm.user_id=(select auth.uid()) and rm.is_active and rm.role in ('owner','manager','waiter')
 ) then raise exception 'Payment method unavailable'; end if;

 table_ctx:=public.resolve_public_table(r.slug,coalesce(p_table_code,''),null);
 if coalesce(table_ctx->>'status','')<>'ok' then raise exception 'A valid active table QR/NFC is required'; end if;
 v_table_id:=(table_ctx->>'table_id')::uuid;
 v_branch_id:=(table_ctx->>'branch_id')::uuid;
 v_table_code:=table_ctx->>'code';

 perform pg_advisory_xact_lock(hashtextextended(r.id::text,0));
 select id,public_token,order_no,subtotal_paise,tax_paise,total_paise
 into v_order_id,v_public_token,v_order_no,v_subtotal,v_tax,v_total
 from public.orders where restaurant_id=r.id and client_key=p_client_key;
 if found then
  return jsonb_build_object('order_id',v_order_id,'order_no',v_order_no,'public_token',v_public_token,
   'subtotal_paise',v_subtotal,'tax_paise',v_tax,'total_paise',v_total,'currency',r.currency,'status','existing');
 end if;

 v_subtotal:=0; v_tax:=0; v_total:=0; -- First pass: validate every item and every option before writing any order rows.
 for v_item_json in select value from jsonb_array_elements(p_items) loop
  v_qty:=coalesce((v_item_json->>'quantity')::integer,1);
  if v_qty not between 1 and 50 then raise exception 'Invalid item quantity'; end if;
  select i.* into v_item from public.menu_items i
   join public.menu_categories c on c.id=i.category_id and c.restaurant_id=i.restaurant_id and c.active
   where i.id=(v_item_json->>'menu_item_id')::uuid and i.restaurant_id=r.id and i.available;
  if not found then raise exception 'Menu item unavailable'; end if;

  v_variant:=null;
  v_unit:=v_item.base_price_paise;
  if nullif(v_item_json->>'variant_id','') is null and exists(select 1 from public.menu_item_variants where item_id=v_item.id and restaurant_id=r.id and available) then raise exception 'Please choose a size'; end if;
  if nullif(v_item_json->>'variant_id','') is not null then
   select * into v_variant from public.menu_item_variants
    where id=(v_item_json->>'variant_id')::uuid and item_id=v_item.id and restaurant_id=r.id and available;
   if not found then raise exception 'Selected variant unavailable'; end if;
   v_unit:=v_unit+v_variant.price_delta_paise;
  end if;

  v_total_options:=case when jsonb_typeof(v_item_json->'option_ids')='array' then jsonb_array_length(v_item_json->'option_ids') else 0 end;
  select count(*) into v_valid_options
   from jsonb_array_elements(coalesce(v_item_json->'option_ids','[]'::jsonb)) x
   join public.customization_options o on o.id=(x.value#>>'{}')::uuid and o.restaurant_id=r.id and o.available
   join public.menu_item_customization_groups mg on mg.group_id=o.group_id and mg.item_id=v_item.id and mg.restaurant_id=r.id
   join public.customization_groups g on g.id=o.group_id and g.restaurant_id=r.id
   where (coalesce(jsonb_array_length(g.rule->'variantNames'),0)=0 or exists(select 1 from jsonb_array_elements_text(g.rule->'variantNames') vn where lower(vn)=lower(coalesce(v_variant.name,''))))
   and (coalesce(jsonb_array_length(g.rule->'whenOptionIds'),0)=0 or exists(select 1 from jsonb_array_elements_text(g.rule->'whenOptionIds') required(id) where exists(select 1 from jsonb_array_elements(coalesce(v_item_json->'option_ids','[]'::jsonb)) selected where selected.value#>>'{}'=required.id)));
  if v_valid_options<>v_total_options then raise exception 'Selected customization unavailable for this item'; end if;

  for v_group in
   select g.* from public.menu_item_customization_groups mg
   join public.customization_groups g on g.id=mg.group_id and g.restaurant_id=mg.restaurant_id
   where mg.item_id=v_item.id and mg.restaurant_id=r.id order by mg.sort
  loop
   if coalesce(jsonb_array_length(v_group.rule->'variantNames'),0)>0 and not exists(select 1 from jsonb_array_elements_text(v_group.rule->'variantNames') vn where lower(vn)=lower(coalesce(v_variant.name,''))) then continue; end if;
   if coalesce(jsonb_array_length(v_group.rule->'whenOptionIds'),0)>0 and not exists(select 1 from jsonb_array_elements_text(v_group.rule->'whenOptionIds') required(id) where exists(select 1 from jsonb_array_elements(coalesce(v_item_json->'option_ids','[]'::jsonb)) selected where selected.value#>>'{}'=required.id)) then continue; end if;
   select count(*) into v_group_count
    from jsonb_array_elements(coalesce(v_item_json->'option_ids','[]'::jsonb)) x
    join public.customization_options o on o.id=(x.value#>>'{}')::uuid
    where o.group_id=v_group.id and o.restaurant_id=r.id and o.available;
   if v_group_count<v_group.min_select or (v_group.max_select>0 and v_group_count>v_group.max_select) then
    raise exception 'Please complete customization group: %',v_group.name;
   end if;
   if not v_group.allow_quantity and exists(
    select 1 from jsonb_array_elements(coalesce(v_item_json->'option_ids','[]'::jsonb)) x
    join public.customization_options o on o.id=(x.value#>>'{}')::uuid
    where o.group_id=v_group.id and o.restaurant_id=r.id and o.available
    group by o.id having count(*)>1
   ) then raise exception 'Quantity is not allowed for customization group: %',v_group.name; end if;
   if v_group.allow_quantity and exists(
    select 1 from jsonb_array_elements(coalesce(v_item_json->'option_ids','[]'::jsonb)) x
    join public.customization_options o on o.id=(x.value#>>'{}')::uuid
    where o.group_id=v_group.id and o.restaurant_id=r.id and o.available
    group by o.id having count(*)>v_group.max_qty
   ) then raise exception 'Maximum customization quantity exceeded: %',v_group.name; end if;
  end loop;

  select coalesce(sum(coalesce((o.price_by_size->>lower(coalesce(v_variant.name,'')))::bigint,o.price_paise)),0) into v_option_sum
   from jsonb_array_elements(coalesce(v_item_json->'option_ids','[]'::jsonb)) x
   join public.customization_options o on o.id=(x.value#>>'{}')::uuid and o.restaurant_id=r.id and o.available;
  v_subtotal:=v_subtotal+greatest(0,v_unit+v_option_sum)*v_qty;
 end loop;

 v_discount:=round(v_subtotal*coalesce(s.auto_discount_bps,0)/10000.0);
 v_tax:=round(greatest(0,v_subtotal-v_discount)*coalesce(s.tax_rate_bps,0)/10000.0);
 v_service:=round(greatest(0,v_subtotal-v_discount)*coalesce(s.service_charge_bps,0)/10000.0);
 v_fees:=coalesce(s.fee_paise,0);
 v_total:=greatest(0,v_subtotal-v_discount)+v_tax+v_service+v_fees;
 v_public_token:=encode(extensions.gen_random_bytes(24),'hex');
 select coalesce(max(order_no),0)+1 into v_order_no from public.orders where restaurant_id=r.id;
 v_status:=case when coalesce(s.auto_accept,false) then 'accepted' else 'placed' end;

 insert into public.orders(restaurant_id,branch_id,table_id,order_no,public_token,client_key,status,
  subtotal_paise,discount_paise,tax_paise,service_charge_paise,fees_paise,total_paise,currency,
  payment_method,payment_status,table_code,language,notes)
 values(r.id,v_branch_id,v_table_id,v_order_no,v_public_token,p_client_key,v_status,
  v_subtotal,v_discount,v_tax,v_service,v_fees,v_total,s.currency,p_payment_method,'pending',
  v_table_code,left(coalesce(p_language,'en'),12),left(coalesce(p_notes,''),1000))
 returning id into v_order_id;

 -- Second pass: persist immutable order snapshots and kitchen tickets.
 for v_item_json in select value from jsonb_array_elements(p_items) loop
  v_qty:=(v_item_json->>'quantity')::integer;
  select i.* into v_item from public.menu_items i
   where i.id=(v_item_json->>'menu_item_id')::uuid and i.restaurant_id=r.id;
  v_variant:=null;
  v_unit:=v_item.base_price_paise;
  if nullif(v_item_json->>'variant_id','') is null and exists(select 1 from public.menu_item_variants where item_id=v_item.id and restaurant_id=r.id and available) then raise exception 'Please choose a size'; end if;
  if nullif(v_item_json->>'variant_id','') is not null then
   select * into v_variant from public.menu_item_variants where id=(v_item_json->>'variant_id')::uuid and item_id=v_item.id and restaurant_id=r.id;
   v_unit:=v_unit+v_variant.price_delta_paise;
  end if;
  select coalesce(sum(coalesce((o.price_by_size->>lower(coalesce(v_variant.name,'')))::bigint,o.price_paise)),0) into v_option_sum
   from jsonb_array_elements(coalesce(v_item_json->'option_ids','[]'::jsonb)) x
   join public.customization_options o on o.id=(x.value#>>'{}')::uuid and o.restaurant_id=r.id;
  v_unit:=greatest(0,v_unit+v_option_sum);v_line:=v_unit*v_qty;
  v_station_id:=coalesce(v_item.station_id,(select c.station_id from public.menu_categories c where c.id=v_item.category_id));
  if v_station_id is null then
   select id into v_station_id from public.kitchen_stations where restaurant_id=r.id and active order by sort limit 1;
  end if;
  if v_station_id is null then
   insert into public.kitchen_stations(restaurant_id,name,sort) values(r.id,'Kitchen',0) returning id into v_station_id;
  end if;
  select name into v_station_name from public.kitchen_stations where id=v_station_id and restaurant_id=r.id;

  insert into public.order_items(order_id,restaurant_id,menu_item_id,name_snapshot,variant_name_snapshot,
   unit_price_paise,quantity,line_total_paise,instructions,station_id,station_name)
  values(v_order_id,r.id,v_item.id,v_item.name,
   case when nullif(v_item_json->>'variant_id','') is null then null else v_variant.name end,
   v_unit,v_qty,v_line,left(coalesce(v_item_json->>'instructions',''),300),v_station_id,coalesce(v_station_name,''))
  returning id into v_order_item_id;

  if jsonb_typeof(v_item_json->'option_ids')='array' then
   for v_option_json in select value from jsonb_array_elements(v_item_json->'option_ids') loop
    select o.* into v_option from public.customization_options o where o.id=(v_option_json#>>'{}')::uuid and o.restaurant_id=r.id;
    select * into v_group from public.customization_groups where id=v_option.group_id and restaurant_id=r.id;
    insert into public.order_item_customizations(order_item_id,restaurant_id,option_id,group_name,option_name,action,quantity,price_delta_paise)
    values(v_order_item_id,r.id,v_option.id,coalesce(v_group.name,'Customization'),v_option.name,coalesce(v_group.kind,'add'),1,coalesce((v_option.price_by_size->>lower(coalesce(v_variant.name,'')))::bigint,v_option.price_paise));
   end loop;
  end if;

  insert into public.kitchen_order_items(restaurant_id,order_id,order_item_id,station_id,status)
  values(r.id,v_order_id,v_order_item_id,v_station_id,v_status);
 end loop;

 insert into public.order_status_history(order_id,restaurant_id,to_status,actor_name,note)
 values(v_order_id,r.id,v_status,'guest','Guest order submitted');
 insert into public.payment_records(restaurant_id,order_id,provider,method,amount_paise,currency,status)
 values(r.id,v_order_id,'manual',p_payment_method,v_total,s.currency,'pending');
 insert into public.notifications(restaurant_id,target_type,type,title,body,order_id)
 values(r.id,'owner','new_order','New customer order','Order #'||v_order_no||' received',v_order_id);

 return jsonb_build_object('order_id',v_order_id,'order_no',v_order_no,'public_token',v_public_token,
  'subtotal_paise',v_subtotal,'discount_paise',v_discount,'tax_paise',v_tax,'service_charge_paise',v_service,
  'fees_paise',v_fees,'total_paise',v_total,'currency',s.currency,'status',v_status);
end;
$function$


CREATE OR REPLACE FUNCTION public.staff_mark_order_paid(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders%rowtype; role_name text;
begin
 select rm.role into role_name from public.restaurant_members rm join public.orders x on x.restaurant_id=rm.restaurant_id
 where x.id=p_order_id and rm.user_id=(select auth.uid()) and rm.is_active=true;
 if role_name is null or role_name not in ('owner','manager','cashier') then raise exception 'Cashier or management role required';end if;
 select * into o from public.orders where id=p_order_id for update;
 if o.id is null then raise exception 'Order not found';end if;
 update public.orders set payment_status='paid',updated_at=now() where id=p_order_id;
 update public.payment_records set status='paid',paid_at=now(),recorded_by=(select auth.uid()) where order_id=p_order_id and status='pending';
 return jsonb_build_object('ok',true);
end;
$function$
