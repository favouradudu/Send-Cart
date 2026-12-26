ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan_expires_at timestamptz;

-- Lock plan_expires_at alongside plan and order_credits
CREATE OR REPLACE FUNCTION public.protect_profile_billing_columns()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.plan := 'free';
      NEW.order_credits := 0;
      NEW.plan_expires_at := NULL;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.plan IS DISTINCT FROM OLD.plan
         OR NEW.order_credits IS DISTINCT FROM OLD.order_credits
         OR NEW.plan_expires_at IS DISTINCT FROM OLD.plan_expires_at THEN
        RAISE EXCEPTION 'Plan and order credits can only be updated after payment verification.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Set 30-day expiry on admin-approved Pro/Power upgrades (extends if already active)
CREATE OR REPLACE FUNCTION public.admin_review_upgrade(p_transaction_id uuid, p_approve boolean, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_tx public.platform_transactions%ROWTYPE;
  v_expected bigint;
  v_entitlement text;
  v_credits integer;
  v_new_expiry timestamptz;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 4 OR length(p_reason) > 500 THEN RAISE EXCEPTION 'A reason of 4 to 500 characters is required'; END IF;
  SELECT * INTO v_tx FROM public.platform_transactions WHERE id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Upgrade request not found'; END IF;
  IF v_tx.status <> 'pending' THEN RAISE EXCEPTION 'This request has already been reviewed'; END IF;

  IF p_approve THEN
    CASE v_tx.plan_type
      WHEN 'booster_50' THEN v_expected := 1000;
      WHEN 'pro_monthly' THEN v_expected := 4500;
      WHEN 'power_monthly' THEN v_expected := 10000;
      ELSE RAISE EXCEPTION 'This request has an unsupported plan type';
    END CASE;
    IF v_tx.amount <> v_expected OR v_tx.currency <> 'NGN' THEN RAISE EXCEPTION 'Amount or currency does not match the listed plan price'; END IF;
    IF v_tx.plan_type = 'booster_50' THEN
      UPDATE public.profiles SET order_credits = order_credits + 50, updated_at = now()
      WHERE id = v_tx.vendor_id RETURNING order_credits INTO v_credits;
      IF NOT FOUND THEN RAISE EXCEPTION 'Vendor not found'; END IF;
      v_entitlement := '50 order credits added; new balance ' || v_credits::text;
    ELSIF v_tx.plan_type = 'pro_monthly' THEN
      UPDATE public.profiles
      SET plan = 'pro',
          plan_expires_at = GREATEST(coalesce(plan_expires_at, now()), now()) + interval '30 days',
          updated_at = now()
      WHERE id = v_tx.vendor_id
      RETURNING plan_expires_at INTO v_new_expiry;
      IF NOT FOUND THEN RAISE EXCEPTION 'Vendor not found'; END IF;
      v_entitlement := 'Pro plan activated until ' || to_char(v_new_expiry AT TIME ZONE 'UTC', 'YYYY-MM-DD');
    ELSE
      UPDATE public.profiles
      SET plan = 'power',
          plan_expires_at = GREATEST(coalesce(plan_expires_at, now()), now()) + interval '30 days',
          updated_at = now()
      WHERE id = v_tx.vendor_id
      RETURNING plan_expires_at INTO v_new_expiry;
      IF NOT FOUND THEN RAISE EXCEPTION 'Vendor not found'; END IF;
      v_entitlement := 'Power plan activated until ' || to_char(v_new_expiry AT TIME ZONE 'UTC', 'YYYY-MM-DD');
    END IF;
    UPDATE public.platform_transactions SET status = 'completed', notes = concat_ws(E'\n', notes, 'Admin verified: ' || trim(p_reason)) WHERE id = p_transaction_id;
  ELSE
    UPDATE public.platform_transactions SET status = 'rejected', notes = concat_ws(E'\n', notes, 'Admin declined: ' || trim(p_reason)) WHERE id = p_transaction_id;
    v_entitlement := 'No plan or credits were changed';
  END IF;

  INSERT INTO public.admin_action_log (actor_user_id, action, target_table, target_id, reason, details)
  VALUES (auth.uid(), CASE WHEN p_approve THEN 'upgrade.approved' ELSE 'upgrade.rejected' END, 'platform_transactions', p_transaction_id::text, trim(p_reason), jsonb_build_object('reference', v_tx.reference, 'vendor_id', v_tx.vendor_id, 'amount', v_tx.amount, 'plan_type', v_tx.plan_type, 'entitlement', v_entitlement));
  RETURN jsonb_build_object('ok', true, 'status', CASE WHEN p_approve THEN 'completed' ELSE 'rejected' END, 'entitlement', v_entitlement);
END;
$function$;
