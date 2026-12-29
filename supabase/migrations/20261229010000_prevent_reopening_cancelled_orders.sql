CREATE OR REPLACE FUNCTION public.restock_on_order_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.status = 'cancelled' AND NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled orders can''t be reopened. Ask the buyer to order again.';
  END IF;

  IF OLD.status IS DISTINCT FROM 'cancelled'
     AND NEW.status = 'cancelled'
     AND OLD.restocked_at IS NULL
     AND NEW.restocked_at IS NULL THEN
    UPDATE public.products AS p
    SET stock = p.stock + sub.qty,
        updated_at = now()
    FROM (
      SELECT product_id, SUM(quantity)::integer AS qty
      FROM public.order_items
      WHERE order_id = NEW.id
      GROUP BY product_id
    ) AS sub
    WHERE p.id = sub.product_id;

    NEW.restocked_at := now();
  END IF;

  RETURN NEW;
END;
$function$;
