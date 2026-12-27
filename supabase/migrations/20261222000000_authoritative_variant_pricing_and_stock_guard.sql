-- 1. Ensure public.products strictly prohibits negative stock at the engine level
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.products'::regclass
      AND conname = 'products_stock_check'
  ) THEN
    ALTER TABLE public.products ADD CONSTRAINT products_stock_check CHECK (stock >= 0);
  END IF;
END $$;

-- 2. Drop legacy 5-parameter signature if still present
DROP FUNCTION IF EXISTS public.place_store_order(uuid, text, text, text, jsonb);

-- 3. Deploy the authoritative place_store_order function with server-side variant price resolution
CREATE OR REPLACE FUNCTION public.place_store_order(
  p_vendor_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_delivery_zone text,
  p_items jsonb,
  p_delivery_address text DEFAULT ''::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_plan text;
  v_plan_expires_at timestamptz;
  v_month_count integer;
  v_credits integer;
  v_zones jsonb;
  v_store_active boolean;
  v_fee integer := 0;
  v_subtotal integer := 0;
  v_item jsonb;
  v_product record;
  v_whatsapp_phone text;
  v_qty integer;
  v_order record;
  v_raw_variant text;
  v_clean_variant text;
  v_unit_price integer;
  v_var_elem jsonb;
  v_price_str text;
  v_clean_opt text;
  v_stock_check record;
  v_variant_matched boolean;
BEGIN
  -- A. Input Shape Validation
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one item';
  END IF;

  IF jsonb_array_length(p_items) > 30 THEN
    RAISE EXCEPTION 'Your basket contains too many items';
  END IF;

  IF length(trim(coalesce(p_customer_name, ''))) < 2 OR length(trim(coalesce(p_customer_name, ''))) > 100 THEN
    RAISE EXCEPTION 'Please enter a valid customer name';
  END IF;

  IF length(regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g')) < 8 OR length(regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g')) > 15 THEN
    RAISE EXCEPTION 'Please enter a valid phone number';
  END IF;

  -- B. Vendor Profile, Store Status & Monthly Quota
  SELECT plan, plan_expires_at, coalesce(order_credits, 0), coalesce(delivery_zones, '{}'::jsonb), coalesce(store_active, false), coalesce(whatsapp_phone, '')
    INTO v_plan, v_plan_expires_at, v_credits, v_zones, v_store_active, v_whatsapp_phone
    FROM public.profiles
    WHERE id = p_vendor_id
    FOR UPDATE;

  -- Treat expired (or undated) paid plans as free
  IF v_plan <> 'free' AND (v_plan_expires_at IS NULL OR v_plan_expires_at <= now()) THEN
    v_plan := 'free';
  END IF;

  IF NOT FOUND OR NOT v_store_active THEN
    RAISE EXCEPTION 'This store is currently unavailable';
  END IF;

  IF length(regexp_replace(v_whatsapp_phone, '[^0-9]', '', 'g')) < 8 THEN
    RAISE EXCEPTION 'This store is not ready to accept orders yet';
  END IF;

  SELECT count(*) INTO v_month_count
    FROM public.orders
    WHERE vendor_id = p_vendor_id
      AND created_at >= (date_trunc('month', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos');

  IF v_plan = 'free' AND v_month_count >= 30 AND v_credits < 1 THEN
    RAISE EXCEPTION 'This store has reached its monthly order limit';
  END IF;

  IF v_zones ? p_delivery_zone THEN
    v_fee := coalesce((v_zones -> p_delivery_zone ->> 'fee')::integer, 0);
  ELSE
    RAISE EXCEPTION 'Selected delivery location is unavailable';
  END IF;

  -- C. Validate Individual Line Quantities (1 to 20)
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 20 THEN
      RAISE EXCEPTION 'Quantity must be between 1 and 20';
    END IF;
  END LOOP;

  -- D. Stock Aggregation Guard (Prevents overselling across variant lines)
  FOR v_stock_check IN
    SELECT
      (elem ->> 'product_id')::uuid AS product_id,
      sum((elem ->> 'quantity')::integer) AS total_requested_qty
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem ->> 'product_id')::uuid
  LOOP
    SELECT * INTO v_product
      FROM public.products
      WHERE id = v_stock_check.product_id
        AND vendor_id = p_vendor_id
        AND visible = true
      FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'A selected item is no longer available';
    END IF;

    IF v_product.stock < v_stock_check.total_requested_qty THEN
      RAISE EXCEPTION 'Not enough stock for %. Only % left.', v_product.name, v_product.stock;
    END IF;
  END LOOP;

  -- E. Authoritative Server-Side Variant Price Resolution & Subtotal Calculation
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    v_raw_variant := trim(coalesce(v_item ->> 'variant', ''));
    v_clean_variant := trim(lower(regexp_replace(v_raw_variant, '(\s*[:=-]\s*|\s*\(\s*)[₦N]\s*[0-9,]+\s*\)?$', '', 'i')));

    SELECT * INTO v_product
      FROM public.products
      WHERE id = (v_item ->> 'product_id')::uuid
        AND vendor_id = p_vendor_id;

    v_unit_price := v_product.price;

    IF jsonb_typeof(v_product.variants) = 'array' AND jsonb_array_length(v_product.variants) > 0 THEN
      IF v_clean_variant = '' THEN
        RAISE EXCEPTION 'Please select a valid option for %.', v_product.name;
      END IF;

      v_variant_matched := false;

      FOR v_var_elem IN SELECT value FROM jsonb_array_elements(v_product.variants) LOOP
        IF jsonb_typeof(v_var_elem) = 'object' THEN
          v_clean_opt := trim(lower(coalesce(v_var_elem ->> 'name', '')));
          IF v_clean_variant = v_clean_opt THEN
            v_variant_matched := true;
            IF (v_var_elem ->> 'price') ~ '^[0-9]+$' AND (v_var_elem ->> 'price')::integer > 0 THEN
              v_unit_price := (v_var_elem ->> 'price')::integer;
            END IF;
            EXIT;
          END IF;
        ELSE
          v_price_str := v_var_elem #>> '{}';
          v_clean_opt := trim(lower(regexp_replace(v_price_str, '(\s*[:=-]\s*|\s*\(\s*)[₦N]\s*[0-9,]+\s*\)?$', '', 'i')));

          IF v_clean_variant = v_clean_opt OR lower(trim(v_raw_variant)) = lower(trim(v_price_str)) THEN
            v_variant_matched := true;
            IF v_price_str ~* '(\s*[:=-]\s*|\s*\(\s*)[₦N]\s*[0-9,]+\s*\)?$' THEN
              v_unit_price := (regexp_replace(substring(v_price_str from '(?i)(?:[:=-]|\()\s*[₦N]\s*([0-9,]+)\s*\)?$'), '[^0-9]', '', 'g'))::integer;
            END IF;
            EXIT;
          END IF;
        END IF;
      END LOOP;

      IF NOT v_variant_matched THEN
        RAISE EXCEPTION 'Option "%" is not available for %.', v_raw_variant, v_product.name;
      END IF;
    END IF;

    v_subtotal := v_subtotal + v_unit_price * v_qty;
  END LOOP;

  -- F. Create Order Header with Accurate Subtotal
  INSERT INTO public.orders (
    vendor_id,
    customer_name,
    customer_phone,
    delivery_zone,
    delivery_address,
    delivery_fee,
    subtotal,
    total
  )
  VALUES (
    p_vendor_id,
    trim(p_customer_name),
    trim(p_customer_phone),
    p_delivery_zone,
    trim(coalesce(p_delivery_address, '')),
    v_fee,
    v_subtotal,
    v_subtotal + v_fee
  )
  RETURNING * INTO v_order;

  -- G. Insert Order Items with Server-Resolved Unit Price and Decrement Stock
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    v_raw_variant := trim(coalesce(v_item ->> 'variant', ''));
    v_clean_variant := trim(lower(regexp_replace(v_raw_variant, '(\s*[:=-]\s*|\s*\(\s*)[₦N]\s*[0-9,]+\s*\)?$', '', 'i')));

    SELECT * INTO v_product
      FROM public.products
      WHERE id = (v_item ->> 'product_id')::uuid
        AND vendor_id = p_vendor_id;

    v_unit_price := v_product.price;

    IF jsonb_typeof(v_product.variants) = 'array' AND jsonb_array_length(v_product.variants) > 0 THEN
      IF v_clean_variant = '' THEN
        RAISE EXCEPTION 'Please select a valid option for %.', v_product.name;
      END IF;

      v_variant_matched := false;

      FOR v_var_elem IN SELECT value FROM jsonb_array_elements(v_product.variants) LOOP
        IF jsonb_typeof(v_var_elem) = 'object' THEN
          v_clean_opt := trim(lower(coalesce(v_var_elem ->> 'name', '')));
          IF v_clean_variant = v_clean_opt THEN
            v_variant_matched := true;
            IF (v_var_elem ->> 'price') ~ '^[0-9]+$' AND (v_var_elem ->> 'price')::integer > 0 THEN
              v_unit_price := (v_var_elem ->> 'price')::integer;
            END IF;
            EXIT;
          END IF;
        ELSE
          v_price_str := v_var_elem #>> '{}';
          v_clean_opt := trim(lower(regexp_replace(v_price_str, '(\s*[:=-]\s*|\s*\(\s*)[₦N]\s*[0-9,]+\s*\)?$', '', 'i')));

          IF v_clean_variant = v_clean_opt OR lower(trim(v_raw_variant)) = lower(trim(v_price_str)) THEN
            v_variant_matched := true;
            IF v_price_str ~* '(\s*[:=-]\s*|\s*\(\s*)[₦N]\s*[0-9,]+\s*\)?$' THEN
              v_unit_price := (regexp_replace(substring(v_price_str from '(?i)(?:[:=-]|\()\s*[₦N]\s*([0-9,]+)\s*\)?$'), '[^0-9]', '', 'g'))::integer;
            END IF;
            EXIT;
          END IF;
        END IF;
      END LOOP;

      IF NOT v_variant_matched THEN
        RAISE EXCEPTION 'Option "%" is not available for %.', v_raw_variant, v_product.name;
      END IF;
    END IF;

    INSERT INTO public.order_items (
      order_id,
      product_id,
      product_name,
      quantity,
      unit_price,
      variant
    )
    VALUES (
      v_order.id,
      v_product.id,
      v_product.name,
      v_qty,
      v_unit_price,
      coalesce(nullif(trim(regexp_replace(v_raw_variant, '(\s*[:=-]\s*|\s*\(\s*)[₦N]\s*[0-9,]+\s*\)?$', '', 'i')), ''), v_raw_variant)
    );

    UPDATE public.products
      SET stock = stock - v_qty, updated_at = now()
      WHERE id = v_product.id;
  END LOOP;

  -- H. Deduct Order Credit on Free Tier
  IF v_plan = 'free' AND v_month_count >= 30 THEN
    UPDATE public.profiles
      SET order_credits = order_credits - 1, updated_at = now()
      WHERE id = p_vendor_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'customer_name', v_order.customer_name,
    'customer_phone', v_order.customer_phone,
    'delivery_zone', v_order.delivery_zone,
    'delivery_address', v_order.delivery_address,
    'delivery_fee', v_order.delivery_fee,
    'subtotal', v_order.subtotal,
    'total', v_order.total,
    'status', v_order.status,
    'created_at', v_order.created_at
  );
END;
$function$;

-- 4. Re-grant execute permissions to public guest shoppers (anon) and authenticated sellers
GRANT EXECUTE ON FUNCTION public.place_store_order(uuid, text, text, text, jsonb, text) TO anon, authenticated;
