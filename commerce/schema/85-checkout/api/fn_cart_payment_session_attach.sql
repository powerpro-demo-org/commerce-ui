--
-- commerce.cart_payment_session_attach: keep provider state (e.g. the Stripe Checkout Session id and URL)
-- on the cart's pending session, so placing the order again reuses it instead of opening another.
-- CM409 when the session is no longer the cart's pending one (the shopper chose again meanwhile).
--
-- p_input: {paymentSessionId, data}
--
CREATE OR REPLACE FUNCTION "commerce"."cart_payment_session_attach"("p_cart_id" uuid, "p_input" jsonb) RETURNS boolean
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart := commerce.cart_lock_open(p_cart_id);
BEGIN
  UPDATE commerce.payment_session s
  SET data = s.data || coalesce(p_input -> 'data', '{}'::jsonb)
  FROM commerce.payment_collection pc
  WHERE pc.id = s.collection_id AND pc.cart_id = v_cart.id
    AND s.id = commerce.input_uuid(p_input -> 'paymentSessionId', 'paymentSessionId') AND s.status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Your payment method changed. Please place your order again';
  END IF;
  RETURN true;
END;
$$;
