--
-- commerce.cart_payment_session_init: the shopper chose how to pay. Recomputes the cart, (re)opens its
-- payment collection and replaces any live session with a new one for the current total. The test
-- provider (code 'system') authorizes on the spot; real providers stay 'pending' until cart_complete records the
-- authorization Node verified with them. A replaced session's provider state (e.g. an open Stripe Checkout
-- Session) is left to expire: an authorization arriving for a canceled session is refused and voided.
-- CM400 for a provider that isn't enabled, CM409 for an empty cart.
--
-- p_input: {providerId}
--
CREATE OR REPLACE FUNCTION "commerce"."cart_payment_session_init"("p_cart_id" uuid, "p_input" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart := commerce.cart_lock_open(p_cart_id);
  v_provider uuid := commerce.input_uuid(p_input -> 'providerId', 'providerId');
  v_collection_id uuid;
  v_total numeric;
  v_authorized boolean;
BEGIN
  IF v_provider IS NULL OR NOT EXISTS (SELECT 1 FROM commerce.payment_provider WHERE id = v_provider AND is_enabled) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'Unknown payment provider';
  END IF;
  PERFORM commerce.cart_recompute(v_cart.id);
  IF NOT EXISTS (SELECT 1 FROM commerce.cart_line_item WHERE cart_id = v_cart.id) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Your cart is empty';
  END IF;
  SELECT total INTO v_total FROM commerce.cart WHERE id = v_cart.id;

  INSERT INTO commerce.payment_collection (cart_id, currency_id) VALUES (v_cart.id, v_cart.currency_id)
  ON CONFLICT (cart_id) DO UPDATE SET currency_id = EXCLUDED.currency_id
  RETURNING id INTO v_collection_id;

  UPDATE commerce.payment_session SET status = 'canceled' WHERE collection_id = v_collection_id AND status <> 'canceled';
  v_authorized := commerce.payment_provider_code(v_provider) = 'system';
  INSERT INTO commerce.payment_session (collection_id, provider_id, status, amount, currency_id, authorized_at)
  VALUES (v_collection_id, v_provider, CASE WHEN v_authorized THEN 'authorized' ELSE 'pending' END::commerce.payment_session_status,
          v_total, v_cart.currency_id, CASE WHEN v_authorized THEN now() END);

  RETURN commerce.store_cart(v_cart.id);
END;
$$;
