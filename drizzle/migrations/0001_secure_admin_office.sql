CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');

CREATE TABLE public.user_roles (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  PRIMARY KEY (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _user_id IS NOT DISTINCT FROM auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = _user_id AND role = _role
    );
$$;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE POLICY "Users can read their own roles"
ON public.user_roles FOR SELECT TO authenticated
USING (user_id = auth.uid());
CREATE POLICY "Admins can read all roles"
ON public.user_roles FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE TABLE public.admin_action_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL,
  action text NOT NULL,
  target_table text NOT NULL,
  target_id text NOT NULL,
  reason text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.admin_action_log TO authenticated;
GRANT ALL ON public.admin_action_log TO service_role;
ALTER TABLE public.admin_action_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read the intervention log"
ON public.admin_action_log FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

ALTER TABLE public.profiles DROP CONSTRAINT profiles_plan_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_plan_check
  CHECK (plan = ANY (ARRAY['free'::text, 'pro'::text, 'power'::text, 'unlimited'::text]));

ALTER TABLE public.platform_transactions ALTER COLUMN status SET DEFAULT 'pending';
ALTER TABLE public.platform_transactions ADD CONSTRAINT platform_transactions_status_check
  CHECK (status = ANY (ARRAY['pending'::text, 'completed'::text, 'rejected'::text]));
DROP POLICY IF EXISTS "Vendors record own transactions" ON public.platform_transactions;
CREATE POLICY "Vendors can record pending upgrade requests"
ON public.platform_transactions FOR INSERT TO authenticated
WITH CHECK (vendor_id = auth.uid() AND status = 'pending');

CREATE POLICY "Admins can view all vendors"
ON public.profiles FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins can view all products"
ON public.products FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins can view all orders"
ON public.orders FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins can view all order items"
ON public.order_items FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins can view all platform transactions"
ON public.platform_transactions FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE OR REPLACE FUNCTION public.admin_get_dashboard_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start timestamptz := date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos';
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  RETURN jsonb_build_object(
    'vendors_total', (SELECT count(*) FROM public.profiles),
    'stores_active', (SELECT count(*) FROM public.profiles WHERE store_active),
    'products_total', (SELECT count(*) FROM public.products),
    'products_live', (SELECT count(*) FROM public.products WHERE visible),
    'orders_total', (SELECT count(*) FROM public.orders),
    'orders_today', (SELECT count(*) FROM public.orders WHERE created_at >= v_start AND created_at < v_start + interval '1 day'),
    'gmv_total', (SELECT coalesce(sum(total), 0) FROM public.orders WHERE status <> 'cancelled'),
    'gmv_today', (SELECT coalesce(sum(total), 0) FROM public.orders WHERE created_at >= v_start AND created_at < v_start + interval '1 day' AND status <> 'cancelled'),
    'upgrade_requests_pending', (SELECT count(*) FROM public.platform_transactions WHERE status = 'pending'),
    'upgrade_amount_pending', (SELECT coalesce(sum(amount), 0) FROM public.platform_transactions WHERE status = 'pending'),
    'platform_revenue_verified', (SELECT coalesce(sum(amount), 0) FROM public.platform_transactions WHERE status = 'completed')
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_dashboard_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_dashboard_summary() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_update_vendor(
  p_vendor_id uuid,
  p_field text,
  p_value jsonb,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_old jsonb;
  v_new jsonb;
  v_text text;
  v_bool boolean;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 4 OR length(p_reason) > 500 THEN RAISE EXCEPTION 'A reason of 4 to 500 characters is required'; END IF;
  IF p_value IS NULL OR jsonb_typeof(p_value -> 'value') = 'null' OR p_value -> 'value' IS NULL THEN RAISE EXCEPTION 'A new value is required'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_vendor_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vendor not found'; END IF;

  CASE p_field
    WHEN 'plan' THEN
      v_text := p_value ->> 'value';
      IF v_text NOT IN ('free', 'pro', 'power', 'unlimited') THEN RAISE EXCEPTION 'Unsupported plan'; END IF;
      v_old := to_jsonb(v_profile.plan); v_new := to_jsonb(v_text);
      UPDATE public.profiles SET plan = v_text, updated_at = now() WHERE id = p_vendor_id;
    WHEN 'store_active' THEN
      IF jsonb_typeof(p_value -> 'value') <> 'boolean' THEN RAISE EXCEPTION 'Store status must be true or false'; END IF;
      v_bool := (p_value ->> 'value')::boolean;
      v_old := to_jsonb(v_profile.store_active); v_new := to_jsonb(v_bool);
      UPDATE public.profiles SET store_active = v_bool, updated_at = now() WHERE id = p_vendor_id;
    WHEN 'store_slug' THEN
      v_text := lower(trim(p_value ->> 'value'));
      IF v_text !~ '^[a-z0-9][a-z0-9-]{2,39}$' THEN RAISE EXCEPTION 'Shop links must be 3 to 40 letters, numbers, or hyphens'; END IF;
      v_old := to_jsonb(v_profile.store_slug); v_new := to_jsonb(v_text);
      UPDATE public.profiles SET store_slug = v_text, updated_at = now() WHERE id = p_vendor_id;
    WHEN 'store_name' THEN
      v_text := trim(p_value ->> 'value');
      IF length(v_text) < 2 OR length(v_text) > 100 THEN RAISE EXCEPTION 'Shop name must be 2 to 100 characters'; END IF;
      v_old := to_jsonb(v_profile.store_name); v_new := to_jsonb(v_text);
      UPDATE public.profiles SET store_name = v_text, updated_at = now() WHERE id = p_vendor_id;
    WHEN 'whatsapp_phone' THEN
      v_text := trim(p_value ->> 'value');
      IF length(v_text) > 40 THEN RAISE EXCEPTION 'WhatsApp number is too long'; END IF;
      v_old := to_jsonb(v_profile.whatsapp_phone); v_new := to_jsonb(v_text);
      UPDATE public.profiles SET whatsapp_phone = v_text, updated_at = now() WHERE id = p_vendor_id;
    ELSE
      RAISE EXCEPTION 'This vendor field cannot be changed here';
  END CASE;

  INSERT INTO public.admin_action_log (actor_user_id, action, target_table, target_id, reason, details)
  VALUES (auth.uid(), 'vendor.' || p_field, 'profiles', p_vendor_id::text, trim(p_reason), jsonb_build_object('before', v_old, 'after', v_new));
  RETURN jsonb_build_object('ok', true, 'field', p_field, 'value', v_new);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_update_vendor(uuid, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_vendor(uuid, text, jsonb, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_adjust_vendor_credits(
  p_vendor_id uuid,
  p_delta integer,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old integer;
  v_new integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF p_delta = 0 OR abs(p_delta) > 1000 THEN RAISE EXCEPTION 'Credit adjustment must be between 1 and 1,000 in either direction'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 4 OR length(p_reason) > 500 THEN RAISE EXCEPTION 'A reason of 4 to 500 characters is required'; END IF;
  SELECT order_credits INTO v_old FROM public.profiles WHERE id = p_vendor_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vendor not found'; END IF;
  IF v_old + p_delta < 0 THEN RAISE EXCEPTION 'Credit balance cannot go below zero'; END IF;
  UPDATE public.profiles SET order_credits = order_credits + p_delta, updated_at = now()
  WHERE id = p_vendor_id RETURNING order_credits INTO v_new;
  INSERT INTO public.admin_action_log (actor_user_id, action, target_table, target_id, reason, details)
  VALUES (auth.uid(), 'vendor.order_credits', 'profiles', p_vendor_id::text, trim(p_reason), jsonb_build_object('delta', p_delta, 'before', v_old, 'after', v_new));
  RETURN jsonb_build_object('ok', true, 'order_credits', v_new);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_adjust_vendor_credits(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_vendor_credits(uuid, integer, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_review_upgrade(
  p_transaction_id uuid,
  p_approve boolean,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.platform_transactions%ROWTYPE;
  v_expected bigint;
  v_entitlement text;
  v_credits integer;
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
      UPDATE public.profiles SET plan = 'pro', updated_at = now() WHERE id = v_tx.vendor_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Vendor not found'; END IF;
      v_entitlement := 'Pro plan activated';
    ELSE
      UPDATE public.profiles SET plan = 'power', updated_at = now() WHERE id = v_tx.vendor_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Vendor not found'; END IF;
      v_entitlement := 'Power plan activated';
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
$$;
REVOKE ALL ON FUNCTION public.admin_review_upgrade(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_upgrade(uuid, boolean, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_update_order_status(
  p_order_id uuid,
  p_status text,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_status text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF p_status NOT IN ('pending_confirmation', 'paid', 'dispatched', 'delivered', 'cancelled') THEN RAISE EXCEPTION 'Unsupported order status'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 4 OR length(p_reason) > 500 THEN RAISE EXCEPTION 'A reason of 4 to 500 characters is required'; END IF;
  SELECT status INTO v_old_status FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  UPDATE public.orders SET status = p_status WHERE id = p_order_id;
  INSERT INTO public.admin_action_log (actor_user_id, action, target_table, target_id, reason, details)
  VALUES (auth.uid(), 'order.status', 'orders', p_order_id::text, trim(p_reason), jsonb_build_object('before', v_old_status, 'after', p_status));
  RETURN jsonb_build_object('ok', true, 'status', p_status);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_update_order_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_order_status(uuid, text, text) TO authenticated, service_role;