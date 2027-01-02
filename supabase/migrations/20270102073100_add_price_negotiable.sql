ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS price_negotiable boolean NOT NULL DEFAULT false;
