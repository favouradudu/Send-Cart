ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_whatsapp_phone_format_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_whatsapp_phone_format_check
  CHECK (
    btrim(whatsapp_phone) = ''
    OR regexp_replace(whatsapp_phone, '\D', '', 'g') ~ '^[0-9]{10,15}$'
  );
  
