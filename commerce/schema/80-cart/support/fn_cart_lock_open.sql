--
-- commerce.cart_lock_open: an open cart, locked (FOR UPDATE) for the rest of the transaction, so concurrent mutations
-- of one cart run one after another. When its session has signed in since (public.realm_account_id(): the same session,
-- upgraded in place) the cart becomes the account's first (customer_cart_attach). CM404 when there is no such cart,
-- CM409 when it is already completed.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_lock_open"("p_cart_id" uuid) RETURNS "commerce"."cart"
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart;
  v_account uuid := public.realm_account_id();
BEGIN
  SELECT * INTO v_cart FROM commerce.cart WHERE id = p_cart_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Cart not found';
  END IF;
  IF v_cart.completed_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Cart is already completed';
  END IF;
  IF v_account IS NOT NULL AND v_cart.realm_session_id = public.realm_session_id() AND v_cart.customer_id IS DISTINCT FROM v_account THEN
    PERFORM commerce.customer_cart_attach(v_cart.id, v_account);
    SELECT * INTO v_cart FROM commerce.cart WHERE id = p_cart_id;
  END IF;
  RETURN v_cart;
END;
$$;
