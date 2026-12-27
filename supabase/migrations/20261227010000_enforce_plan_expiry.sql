CREATE OR REPLACE FUNCTION public.enforce_active_product_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_plan text;
  v_plan_expires_at timestamptz;
  v_limit integer;
  v_active_count integer;
BEGIN
  -- Archived/backroom products do not use an active slot
  IF NEW.visible IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  -- Editing an already-active product for the same seller does not claim a new slot
  IF TG_OP = 'UPDATE' AND OLD.visible IS TRUE AND OLD.vendor_id = NEW.vendor_id THEN
    RETURN NEW;
  END IF;

  -- Lock the vendor profile row so two rapid saves cannot bypass the limit together
  SELECT COALESCE(plan, 'free'), plan_expires_at
    INTO v_plan, v_plan_expires_at
    FROM public.profiles
   WHERE id = NEW.vendor_id
     FOR UPDATE;

  -- Treat expired (or undated) paid plans as free
  IF v_plan <> 'free' AND (v_plan_expires_at IS NULL OR v_plan_expires_at <= now()) THEN
    v_plan := 'free';
  END IF;

  IF v_plan = 'power' THEN
    RETURN NEW;
  ELSIF v_plan = 'pro' THEN
    v_limit := 50;
  ELSE
    v_limit := 8;
  END IF;

  SELECT COUNT(*)
    INTO v_active_count
    FROM public.products
   WHERE vendor_id = NEW.vendor_id
     AND visible = true
     AND (TG_OP = 'INSERT' OR id <> NEW.id);

  IF v_active_count >= v_limit THEN
    RAISE EXCEPTION 'Active product limit reached (% of % slots used). Archive an active item or upgrade your plan.',
      v_active_count, v_limit;
  END IF;

  RETURN NEW;
END;
$function$;
