-- Prevent sellers (and anonymous callers) from setting or changing plan / order_credits directly.
-- Must stay SECURITY INVOKER (default) so current_user reflects the actual caller:
--   - Direct browser call (authenticated / anon)  -> blocked on UPDATE, forced to free/0 on INSERT
--   - verifyPaystackUpgrade (service_role)        -> allowed
--   - SECURITY DEFINER functions owned by postgres
--     (admin_review_upgrade, admin_adjust_vendor_credits,
--      admin_update_vendor, place_store_order, handle_new_vendor) -> allowed

CREATE OR REPLACE FUNCTION public.protect_profile_billing_columns()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.plan := 'free';
      NEW.order_credits := 0;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.plan IS DISTINCT FROM OLD.plan
         OR NEW.order_credits IS DISTINCT FROM OLD.order_credits THEN
        RAISE EXCEPTION 'Plan and order credits can only be updated after payment verification.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_billing_columns ON public.profiles;

CREATE TRIGGER trg_protect_profile_billing_columns
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_billing_columns();
