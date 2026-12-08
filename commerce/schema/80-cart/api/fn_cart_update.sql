--
-- commerce.cart_update: change the cart's email, locale, shipping or billing address, or where the shopper came
-- from (attribution, see cart_attribution_from_api). Only the keys present
-- in p_patch change; JSON null clears. A new shipping country may move the cart to another region and
-- currency -- the recompute then drops lines and shipping methods that cannot be bought there.
--
-- p_patch: {email?, locale?, shippingAddress?: StoreAddress | null, billingAddress?: StoreAddress | null, attribution?}
--
CREATE OR REPLACE FUNCTION "commerce"."cart_update"("p_cart_id" uuid, "p_patch" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart := commerce.cart_lock_open(p_cart_id);
  v_email text := commerce.input_text(p_patch -> 'email', 'email', 320);
  v_shipping jsonb := commerce.cart_address_from_api(p_patch -> 'shippingAddress', 'shippingAddress');
  v_region commerce.region;
BEGIN
  IF v_email IS NOT NULL AND v_email !~ '^[^\s@]+@[^\s@]+$' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'email is invalid';
  END IF;
  IF v_shipping IS NOT NULL THEN
    v_region := commerce.cart_region_for_country(v_shipping ->> 'country_code');
  END IF;

  UPDATE commerce.cart SET
    email = CASE WHEN p_patch ? 'email' THEN v_email ELSE email END,
    locale = CASE WHEN p_patch ? 'locale' THEN commerce.input_text(p_patch -> 'locale', 'locale', 35) ELSE locale END,
    shipping_address = CASE WHEN p_patch ? 'shippingAddress' THEN v_shipping ELSE shipping_address END,
    billing_address = CASE WHEN p_patch ? 'billingAddress'
                           THEN commerce.cart_address_from_api(p_patch -> 'billingAddress', 'billingAddress')
                           ELSE billing_address END,
    attribution = CASE WHEN p_patch ? 'attribution' THEN commerce.cart_attribution_from_api(p_patch -> 'attribution') ELSE attribution END,
    region_id = coalesce(v_region.id, region_id),
    currency_id = coalesce(v_region.currency_id, currency_id)
  WHERE id = v_cart.id;

  PERFORM commerce.cart_recompute(v_cart.id);
  RETURN commerce.store_cart(v_cart.id);
END;
$$;
