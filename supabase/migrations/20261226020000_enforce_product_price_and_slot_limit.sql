-- 1. Require every new or updated product price to be greater than ₦0
ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_price_check;

ALTER TABLE public.products
  ADD CONSTRAINT products_price_check
  CHECK (price > 0) NOT VALID;

-- 2. Enforce active display slot limits in the database (8 free, 50 pro, unlimited power)
CREATE OR REPLACE FUNCTION public.enforce_active_product_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan text;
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
  SELECT COALESCE(plan, 'free')
    INTO v_plan
    FROM public.profiles
   WHERE id = NEW.vendor_id
     FOR UPDATE;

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
$$;

DROP TRIGGER IF EXISTS trg_enforce_active_product_limit ON public.products;

CREATE TRIGGER trg_enforce_active_product_limit
  BEFORE INSERT OR UPDATE OF visible, vendor_id ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_active_product_limit();
