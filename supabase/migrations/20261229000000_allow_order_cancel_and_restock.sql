-- 1. Allow 'cancelled' in orders_status_check
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (status = ANY (ARRAY['pending_confirmation'::text, 'paid'::text, 'dispatched'::text, 'delivered'::text, 'cancelled'::text]));

-- 2. Track whether an order has already been restocked (guarantees restock runs at most once)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS restocked_at timestamptz;

-- 3. Lock restocked_at so sellers cannot reset it from the browser
CREATE OR REPLACE FUNCTION public.protect_order_immutable_columns()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.order_number IS DISTINCT FROM OLD.order_number
       OR NEW.vendor_id IS DISTINCT FROM OLD.vendor_id
       OR NEW.customer_name IS DISTINCT FROM OLD.customer_name
       OR NEW.customer_phone IS DISTINCT FROM OLD.customer_phone
       OR NEW.delivery_zone IS DISTINCT FROM OLD.delivery_zone
       OR NEW.delivery_address IS DISTINCT FROM OLD.delivery_address
       OR NEW.delivery_fee IS DISTINCT FROM OLD.delivery_fee
       OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
       OR NEW.total IS DISTINCT FROM OLD.total
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.restocked_at IS DISTINCT FROM OLD.restocked_at THEN
      RAISE EXCEPTION 'Only order status and dispatch note can be updated by the seller.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Restock items once when an order moves to 'cancelled'
CREATE OR REPLACE FUNCTION public.restock_on_order_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM 'cancelled'
     AND NEW.status = 'cancelled'
     AND OLD.restocked_at IS NULL
     AND NEW.restocked_at IS NULL THEN
    UPDATE public.products AS p
    SET stock = p.stock + sub.qty,
        updated_at = now()
    FROM (
      SELECT product_id, SUM(quantity)::integer AS qty
      FROM public.order_items
      WHERE order_id = NEW.id
      GROUP BY product_id
    ) AS sub
    WHERE p.id = sub.product_id;

    NEW.restocked_at := now();
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.restock_on_order_cancel() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_restock_on_order_cancel ON public.orders;
CREATE TRIGGER trg_restock_on_order_cancel
  BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.restock_on_order_cancel();
