-- Prevent sellers (and anonymous callers) from altering order amounts or identity fields.
-- Sellers can only update status and dispatch_note directly.
-- Must stay SECURITY INVOKER (default) so current_user reflects the actual caller:
--   - Direct browser call (authenticated / anon) -> blocked on protected columns
--   - SECURITY DEFINER functions (place_store_order, admin RPCs) & service_role -> allowed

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
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Only order status and dispatch note can be updated by the seller.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_order_immutable_columns ON public.orders;

CREATE TRIGGER trg_protect_order_immutable_columns
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_order_immutable_columns();
