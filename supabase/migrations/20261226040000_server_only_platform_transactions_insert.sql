-- Pending upgrade payment records are now created exclusively by the server
-- (startPaystackUpgrade via service_role). Block direct browser inserts.
DROP POLICY IF EXISTS "Vendors can record pending upgrade requests"
  ON public.platform_transactions;
