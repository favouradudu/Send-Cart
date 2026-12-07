ALTER FUNCTION public.place_store_order(uuid, text, text, text, jsonb, text) SET search_path = '';

DROP POLICY IF EXISTS "Public can submit feedback" ON public.feedback_messages;
CREATE POLICY "Public can submit feedback"
ON public.feedback_messages
FOR INSERT TO public
WITH CHECK (
  category IN ('idea', 'issue', 'praise', 'other')
  AND length(btrim(message)) > 0
  AND length(btrim(sender_contact)) > 0
  AND status = 'unread'
  AND admin_notes IS NULL
  AND (user_id IS NULL OR user_id = auth.uid())
  AND (sender_name IS NULL OR length(sender_name) <= 100)
  AND (page_url IS NULL OR length(page_url) <= 2048)
);

DROP POLICY IF EXISTS "Public read store media" ON storage.objects;
CREATE POLICY "Vendors can list own store media"
ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'store-media'
  AND (storage.foldername(name))[1] = auth.uid()::text
);