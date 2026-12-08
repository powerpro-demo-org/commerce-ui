--
-- commerce.customer_cart_attach: makes an open cart the signed-in customer's -- when its session signs in
-- (cart_lock_open) and when a signed-in shopper starts a cart (cart_create). Fills the cart's email if empty, and an
-- incomplete shipping address from the default one when it ships to the same country (another country would move the
-- cart to another market; the shopper can pick it at checkout instead). The caller recomputes if it needs to.
--
CREATE OR REPLACE FUNCTION "commerce"."customer_cart_attach"("p_cart_id" uuid, "p_customer_id" uuid) RETURNS void
    LANGUAGE "sql" VOLATILE
    AS $$
  UPDATE commerce.cart c SET
    customer_id = cu.id,
    email = coalesce(c.email, cu.email),
    shipping_address = CASE
      WHEN NOT commerce.address_is_complete(c.shipping_address) AND d.address ->> 'country_code' = c.shipping_address ->> 'country_code'
      THEN d.address ELSE c.shipping_address END
  FROM commerce.customer cu
  LEFT JOIN commerce.customer_address d ON d.customer_id = cu.id AND d.is_default
  WHERE cu.id = p_customer_id AND c.id = p_cart_id AND c.deleted_at IS NULL AND c.completed_at IS NULL
$$;
