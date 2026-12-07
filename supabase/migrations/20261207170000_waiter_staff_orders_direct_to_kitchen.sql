-- Staff-created waiter orders are accepted immediately and sent to Kitchen.
-- Guest QR orders keep their independent 120-second waiter verification workflow.
CREATE OR REPLACE FUNCTION public.staff_place_table_order(
  p_table_code text,
  p_items jsonb,
  p_notes text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_restaurant public.restaurants%rowtype;
  v_role text;
  v_client_key text;
  v_result jsonb;
  v_order public.orders%rowtype;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in is required';
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'Add at least one menu item';
  END IF;

  SELECT r.* INTO v_restaurant
  FROM public.restaurants r
  JOIN public.restaurant_members rm ON rm.restaurant_id = r.id
  WHERE rm.user_id = (SELECT auth.uid())
    AND rm.is_active = true
    AND rm.role IN ('owner','manager','waiter')
    AND r.status = 'active'
    AND EXISTS (
      SELECT 1
      FROM public.tables t
      JOIN public.branches b ON b.id = t.branch_id
      WHERE t.restaurant_id = r.id
        AND t.code = upper(trim(coalesce(p_table_code,'')))
        AND t.active = true
        AND b.active = true
        AND b.restaurant_id = r.id
    )
  LIMIT 1;

  IF v_restaurant.id IS NULL THEN
    RAISE EXCEPTION 'Active table not found or access denied';
  END IF;

  SELECT rm.role INTO v_role
  FROM public.restaurant_members rm
  WHERE rm.restaurant_id = v_restaurant.id
    AND rm.user_id = (SELECT auth.uid())
    AND rm.is_active = true
    AND rm.role IN ('owner','manager','waiter')
  LIMIT 1;

  v_client_key := 'staff-' || replace(gen_random_uuid()::text,'-','');

  v_result := public.place_guest_order(
    v_restaurant.slug,
    v_client_key,
    p_items,
    'cash',
    upper(trim(p_table_code)),
    'en',
    left(coalesce(p_notes,''),1000)
  );

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = (v_result->>'order_id')::uuid
    AND restaurant_id = v_restaurant.id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff order could not be loaded';
  END IF;

  IF v_order.status = 'pending_confirmation' THEN
    UPDATE public.orders
    SET status = 'accepted',
        confirmed_at = coalesce(confirmed_at, now()),
        confirmed_by = coalesce(confirmed_by, (SELECT auth.uid())),
        updated_at = now()
    WHERE id = v_order.id
      AND restaurant_id = v_restaurant.id;

    UPDATE public.kitchen_order_items
    SET status = 'accepted'
    WHERE order_id = v_order.id
      AND restaurant_id = v_restaurant.id
      AND status IN ('pending_confirmation','placed');

    INSERT INTO public.order_status_history(
      order_id, restaurant_id, from_status, to_status, actor_name, note
    )
    VALUES (
      v_order.id,
      v_restaurant.id,
      'pending_confirmation',
      'accepted',
      v_role,
      'Staff-created order sent directly to Kitchen; guest verification not required'
    );

    UPDATE public.order_status_history
    SET actor_name = v_role,
        note = 'Order taken by ' || v_role || ' for table ' || upper(trim(p_table_code))
    WHERE order_id = v_order.id
      AND actor_name = 'guest'
      AND note = 'Guest order submitted';
  END IF;

  RETURN v_result || jsonb_build_object(
    'created_by_role', v_role,
    'table_code', upper(trim(p_table_code)),
    'status', 'accepted',
    'message', 'Staff order sent directly to Kitchen'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.staff_place_table_order(text,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_place_table_order(text,jsonb,text) TO authenticated;
