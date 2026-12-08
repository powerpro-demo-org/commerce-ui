--
-- commerce.cart_complete: the shopper places the order -- the cart locked (cart_lock_open: still open, the session's
-- account stamped), then the sql meta_action commerce.cart_complete (managed/meta-actions/cart-complete.sql: the whole
-- flow, one transaction; see it for what it returns). This function is only "which cart, locked". A completed cart
-- answers the meta_action's way too (its order, idempotent), so a second "Place order" sees the first's order.
-- CM404 when there is no such cart.
--
-- p_authorization: a provider authorization a script has verified (see payment_session_authorize), or NULL.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_complete"("p_cart_id" uuid, "p_authorization" jsonb DEFAULT NULL) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart;
BEGIN
  SELECT * INTO v_cart FROM commerce.cart WHERE id = p_cart_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Cart not found';
  END IF;
  IF v_cart.completed_at IS NULL THEN
    PERFORM commerce.cart_lock_open(v_cart.id);
  END IF;
  RETURN public.meta_action_call('commerce.cart_complete', jsonb_build_object('cartId', v_cart.id, 'authorization', p_authorization));
END;
$$;
