--
-- commerce.order_payment_get: an order's payment for staff. returns {payment: store_payment_admin};
-- CM404 for an unknown order.
--
CREATE OR REPLACE FUNCTION "commerce"."order_payment_get"("p_order_id" uuid) RETURNS jsonb
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
  v_payment jsonb := commerce.store_payment_admin(p_order_id);
BEGIN
  IF v_payment IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Order not found';
  END IF;
  RETURN jsonb_build_object('payment', v_payment);
END;
$$;
