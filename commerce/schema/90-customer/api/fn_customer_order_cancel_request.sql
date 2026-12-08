--
-- commerce.customer_order_cancel_request: the shopper asks to cancel one of their orders (session_order_ids: one their
-- session placed, or their account's; the sql action commerce.order_cancel_request, granted on the door). Only records the
-- ask (order.cancel_requested_at; the row fact 'order.cancel_requested' is it becoming set) -- the order process decides
-- and cancels it. Idempotent: asking again answers the order as it is (only the first ask is written). Whether the
-- order may still be asked to cancel is the column's editable rule (order_cancelable); this only knows who the shopper
-- is.
-- returns {order: StoreOrder}; CM404 not theirs, RR409 it can no longer be canceled (an imported
-- order too: canceled on its marketplace).
--
CREATE OR REPLACE FUNCTION "commerce"."customer_order_cancel_request"("p_order_id" uuid) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
BEGIN
  IF p_order_id IS NULL OR p_order_id NOT IN (SELECT commerce.session_order_ids()) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Order not found';
  END IF;
  UPDATE commerce."order" SET cancel_requested_at = now() WHERE id = p_order_id AND cancel_requested_at IS NULL;
  RETURN jsonb_build_object('order', commerce.store_order(p_order_id));
END;
$$;
