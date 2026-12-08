--
-- commerce.payment_lock_for_order: the order's payment, locked (FOR UPDATE, waiting at most 3 seconds) -- after the
-- order's own row (order_lock: one lock order for everything about an order).
-- CM404 when the order has none; CM409 when its channel manages it (order_require_merchant_managed).
--
CREATE OR REPLACE FUNCTION "commerce"."payment_lock_for_order"("p_order_id" uuid) RETURNS "commerce"."payment"
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_payment commerce.payment;
BEGIN
  PERFORM commerce.order_lock(p_order_id);
  SELECT * INTO v_payment FROM commerce.payment WHERE order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM commerce.order_require_merchant_managed(p_order_id);
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'This order has no payment';
  END IF;
  RETURN v_payment;
END;
$$;
