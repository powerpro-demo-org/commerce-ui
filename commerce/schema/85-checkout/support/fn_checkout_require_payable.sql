--
-- commerce.checkout_require_payable: CM409 (with what to fix, in the shopper's words) unless a recomputed
-- cart can be paid for and become an order: lines, email, a complete shipping address, a shipping method, discounts
-- that fit their lines (checked here, not by a constraint: while a recompute runs, a line can be repriced before its
-- discounts are), and a live payment session for exactly the current total in the cart's currency. Returns that session;
-- whether it is authorized yet is up to the caller (cart_complete).
--

CREATE OR REPLACE FUNCTION "commerce"."checkout_require_payable"("p_cart_id" uuid) RETURNS "commerce"."payment_session"
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
  v_cart commerce.cart;
  v_session commerce.payment_session;
  v_total numeric;
BEGIN
  SELECT * INTO v_cart FROM commerce.cart WHERE id = p_cart_id;
  IF NOT EXISTS (SELECT 1 FROM commerce.cart_line_item WHERE cart_id = p_cart_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Your cart is empty';
  END IF;
  IF EXISTS (SELECT 1 FROM commerce.cart_line_item WHERE cart_id = p_cart_id AND raw_discount - raw_subtotal > 1e-9)
     OR EXISTS (SELECT 1 FROM commerce.cart_shipping_method WHERE cart_id = p_cart_id AND raw_discount - raw_subtotal > 1e-9) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'The discounts exceed the price. Please review your cart';
  END IF;

  IF v_cart.email IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Add your email address';
  END IF;
  IF NOT commerce.address_is_complete(v_cart.shipping_address) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Add a complete shipping address';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM commerce.cart_shipping_method WHERE cart_id = p_cart_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Choose a shipping method';
  END IF;

  SELECT s.* INTO v_session
  FROM commerce.payment_collection pc
  JOIN commerce.payment_session s ON s.collection_id = pc.id AND s.status <> 'canceled'
  WHERE pc.cart_id = p_cart_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Choose how to pay';
  END IF;
  v_total := v_cart.total;
  IF v_session.amount <> v_total OR v_session.currency_id <> v_cart.currency_id THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Your cart total changed. Please confirm your payment again';
  END IF;
  RETURN v_session;
END;
$$;
