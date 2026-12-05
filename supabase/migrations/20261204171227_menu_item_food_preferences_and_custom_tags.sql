-- Add menu identity labels without changing existing dish records or order snapshots.
ALTER TABLE public.menu_items
  ADD COLUMN IF NOT EXISTS food_preference text NOT NULL DEFAULT 'unspecified',
  ADD COLUMN IF NOT EXISTS spice_level text NOT NULL DEFAULT 'unspecified',
  ADD COLUMN IF NOT EXISTS custom_tags text[] NOT NULL DEFAULT '{}'::text[];

ALTER TABLE public.menu_items
  DROP CONSTRAINT IF EXISTS menu_items_food_preference_check,
  ADD CONSTRAINT menu_items_food_preference_check
    CHECK (food_preference IN ('vegetarian', 'non_vegetarian', 'vegan', 'jain', 'contains_egg', 'unspecified')),
  DROP CONSTRAINT IF EXISTS menu_items_spice_level_check,
  ADD CONSTRAINT menu_items_spice_level_check
    CHECK (spice_level IN ('none', 'mild', 'medium', 'hot', 'extra_hot', 'unspecified')),
  DROP CONSTRAINT IF EXISTS menu_items_custom_tags_limit_check,
  ADD CONSTRAINT menu_items_custom_tags_limit_check
    CHECK (cardinality(custom_tags) <= 8);

-- Keep the public QR menu payload in sync with the owner Menu Studio editor.
CREATE OR REPLACE FUNCTION public.get_public_menu_unchecked(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.restaurants%rowtype; result jsonb;
begin
 select * into r from public.restaurants where slug=lower(trim(p_slug)) and status='active';
 if not found then return null; end if;
 select jsonb_build_object(
  'restaurant',jsonb_build_object('id',r.id,'slug',r.slug,'name',r.name,'tagline',r.tagline,
   'logo_asset_id',r.logo_asset_id,'cover_asset_id',r.cover_asset_id,'primary_color',r.primary_color,
   'accent_color',r.accent_color,'theme',r.theme,'default_language',r.default_language,'languages',r.languages),
  'settings',(select jsonb_build_object('currency',s.currency,'timezone',s.timezone,'tax_rate_bps',s.tax_rate_bps,
   'tax_label',s.tax_label,'service_charge_bps',s.service_charge_bps,'fee_paise',s.fee_paise,
   'fee_label',s.fee_label,'auto_discount_bps',s.auto_discount_bps,'ordering_enabled',s.ordering_enabled,
   'payment_methods',s.payment_methods) from public.restaurant_settings s where s.restaurant_id=r.id),
  'categories',(select coalesce(jsonb_agg(jsonb_build_object(
   'id',c.id,'name',c.name,'description',c.description,'translations',c.translations,'sort',c.sort,
   'available_from',case when c.available_from is null then null else to_char(c.available_from,'HH24:MI') end,'available_to',case when c.available_to is null then null else to_char(c.available_to,'HH24:MI') end,
   'items',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',i.id,'category_id',i.category_id,'name',i.name,'description',i.description,'translations',i.translations,
    'ingredients',i.ingredients,'base_price_paise',i.base_price_paise,'image_asset_id',i.image_asset_id,
    'image_url',i.image_url,'model_asset_id',i.model_asset_id,'visual',i.visual,'featured',i.featured,
    'food_preference',i.food_preference,'spice_level',i.spice_level,'custom_tags',i.custom_tags,
    'prep_minutes',i.prep_minutes,'station_id',i.station_id,'available_from',case when i.available_from is null then null else to_char(i.available_from,'HH24:MI') end,'available_to',case when i.available_to is null then null else to_char(i.available_to,'HH24:MI') end,
    'variants',(select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'price_delta_paise',v.price_delta_paise,
      'is_default',v.is_default,'available',v.available) order by v.sort),'[]'::jsonb)
      from public.menu_item_variants v where v.item_id=i.id and v.available),
    'customization_groups',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',g.id,'name',g.name,'kind',g.kind,'min_select',g.min_select,'max_select',g.max_select,
      'allow_quantity',g.allow_quantity,'max_qty',g.max_qty,'rule',g.rule,'translations',g.translations,
      'options',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'translations',o.translations,
       'price_paise',o.price_paise,'price_by_size',o.price_by_size,'available',o.available,
       'is_default',o.is_default,'layer',o.layer) order by o.sort),'[]'::jsonb)
       from public.customization_options o where o.group_id=g.id and o.available)
     ) order by mg.sort),'[]'::jsonb)
     from public.menu_item_customization_groups mg join public.customization_groups g on g.id=mg.group_id
     where mg.item_id=i.id and mg.restaurant_id=r.id)
   ) order by i.sort),'[]'::jsonb)
   from public.menu_items i where i.category_id=c.id and i.restaurant_id=r.id and i.available)
  ) order by c.sort),'[]'::jsonb) from public.menu_categories c where c.restaurant_id=r.id and c.active)
 ) into result;
 return result;
end;
$function$;

-- Preserve the existing manager/member RLS model for the new columns.
GRANT SELECT (food_preference, spice_level, custom_tags) ON public.menu_items TO authenticated, service_role;
GRANT INSERT (food_preference, spice_level, custom_tags) ON public.menu_items TO authenticated, service_role;
GRANT UPDATE (food_preference, spice_level, custom_tags) ON public.menu_items TO authenticated, service_role;
