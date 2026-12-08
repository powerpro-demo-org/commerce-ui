--
-- commerce.payment_session_complete_cart: place the order of the cart a payment session belongs to, with
-- the authorization the provider holds for it. For provider webhooks (e.g. Stripe's checkout.session.completed
-- when the shopper never came back to the storefront): no shopper's session calls it, the payment session identifies the cart.
-- Same flow and answer as cart_complete (the sql meta_action commerce.cart_complete); this is only "whose cart" (A4's
-- endpoint replaces it). CM404 for an unknown session.
--
CREATE OR REPLACE FUNCTION "commerce"."payment_session_complete_cart"("p_session_id" uuid, "p_authorization" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart;
BEGIN
  SELECT c.* INTO v_cart
  FROM commerce.payment_session s
  JOIN commerce.payment_collection pc ON pc.id = s.collection_id
  JOIN commerce.cart c ON c.id = pc.cart_id
  WHERE s.id = p_session_id AND c.deleted_at IS NULL
  FOR UPDATE OF c;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Cart not found';
  END IF;
  RETURN public.meta_action_call('commerce.cart_complete', jsonb_build_object('cartId', v_cart.id, 'authorization', p_authorization));
END;
$$;
