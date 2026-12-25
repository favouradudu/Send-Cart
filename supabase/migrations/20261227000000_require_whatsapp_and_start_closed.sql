-- 1. New shops start closed by default
ALTER TABLE public.profiles
  ALTER COLUMN store_active SET DEFAULT false;

-- 2. Update auto-created vendor profiles to start closed
CREATE OR REPLACE FUNCTION public.handle_new_vendor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  base_slug text;
  final_slug text;
  counter int := 1;
  assigned_vendor_code text;
BEGIN
  base_slug := lower(regexp_replace(split_part(coalesce(new.email, 'vendor'), '@', 1), '[^a-z0-9]', '', 'g'));
  IF base_slug IS NULL OR length(base_slug) < 3 THEN
    base_slug := 'shop-' || substr(new.id::text, 1, 8);
  END IF;

  final_slug := base_slug;
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE store_slug = final_slug) LOOP
    final_slug := base_slug || '-' || counter::text;
    counter := counter + 1;
  END LOOP;

  assigned_vendor_code := 'SC-VND-' || lpad(nextval('public.vendor_code_seq')::text, 5, '0');

  INSERT INTO public.profiles (
    id,
    vendor_code,
    store_slug,
    store_name,
    bio,
    avatar_url,
    whatsapp_phone,
    instagram_handle,
    bank_name,
    bank_account,
    bank_account_name,
    delivery_zones,
    store_active,
    plan,
    order_credits,
    store_theme
  ) VALUES (
    new.id,
    assigned_vendor_code,
    final_slug,
    coalesce(initcap(split_part(new.email, '@', 1)), 'My Shop'),
    'Quality products available to order directly on WhatsApp.',
    '',
    '',
    '',
    'Access Bank',
    '',
    '',
    jsonb_build_object(
      'Mainland Central (Ikeja, Yaba, Surulere)', jsonb_build_object('fee', 2500),
      'Mainland Outskirts (Ikorodu, Epe, Badagry)', jsonb_build_object('fee', 5000),
      'Island Central (Ikoyi, VI, Lekki Phase 1)', jsonb_build_object('fee', 3500),
      'Park Waybill (Pay driver at park upon collection)', jsonb_build_object('fee', 0),
      'Interstate Courier (Fee confirmed on WhatsApp)', jsonb_build_object('fee', 0)
    ),
    false,
    'free',
    0,
    'editorial'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$function$;
