CREATE OR REPLACE FUNCTION public.complete_paystack_upgrade(
  p_reference text,
  p_vendor_id uuid,
  p_plan_type text,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.platform_transactions%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_new_credits integer;
  v_new_plan text;
  v_new_expiry timestamptz;
BEGIN
  SELECT *
  INTO v_tx
  FROM public.platform_transactions
  WHERE reference = p_reference
    AND vendor_id = p_vendor_id
    AND plan_type = p_plan_type
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment reference not found for your account.';
  END IF;

  IF v_tx.status <> 'pending' THEN
    RAISE EXCEPTION 'This payment reference has already been used.';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = p_vendor_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Seller profile not found.';
  END IF;

  IF p_plan_type = 'booster_50' THEN
    v_new_credits := COALESCE(v_profile.order_credits, 0) + 50;

    UPDATE public.profiles
    SET order_credits = v_new_credits
    WHERE id = p_vendor_id;

    UPDATE public.platform_transactions
    SET status = 'completed',
        notes = COALESCE(p_notes, notes)
    WHERE id = v_tx.id;

    RETURN jsonb_build_object(
      'success', true,
      'tier', 'credits',
      'order_credits', v_new_credits
    );
  ELSIF p_plan_type IN ('pro_monthly', 'power_monthly') THEN
    v_new_plan := CASE WHEN p_plan_type = 'power_monthly' THEN 'power' ELSE 'pro' END;
    v_new_expiry := GREATEST(COALESCE(v_profile.plan_expires_at, now()), now()) + interval '30 days';

    UPDATE public.profiles
    SET plan = v_new_plan,
        plan_expires_at = v_new_expiry
    WHERE id = p_vendor_id;

    UPDATE public.platform_transactions
    SET status = 'completed',
        notes = COALESCE(p_notes, notes)
    WHERE id = v_tx.id;

    RETURN jsonb_build_object(
      'success', true,
      'tier', v_new_plan,
      'plan', v_new_plan,
      'plan_expires_at', v_new_expiry
    );
  ELSE
    RAISE EXCEPTION 'Unsupported plan type: %', p_plan_type;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_paystack_upgrade(text, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_paystack_upgrade(text, uuid, text, text) TO service_role;
