--
-- commerce.cart_create: a new cart for a market's country. Made on the storefront (a realm session:
-- public.realm_session_id()), it is that session's one open cart -- an open one it had is dropped (deleted_at) -- and,
-- signed in, the account's (customer_cart_attach). Made otherwise (a staff test order, a smoke), it belongs to no session.
--
-- p_input: {countryCode, locale?}   returns StoreCart (its id is the cart's)
--
CREATE OR REPLACE FUNCTION "commerce"."cart_create"("p_input" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_address jsonb;
  v_region commerce.region;
  v_session uuid := public.realm_session_id();
  v_cart_id uuid;
BEGIN
  IF jsonb_typeof(p_input -> 'countryCode') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'countryCode is required';
  END IF;
  v_address := commerce.cart_address_from_api(jsonb_build_object('countryCode', p_input -> 'countryCode'), 'countryCode');
  v_region := commerce.cart_region_for_country(v_address ->> 'country_code');

  IF v_session IS NOT NULL THEN
    UPDATE commerce.cart SET deleted_at = now()
     WHERE realm_session_id = v_session AND completed_at IS NULL AND deleted_at IS NULL;
  END IF;
  INSERT INTO commerce.cart (realm_session_id, region_id, currency_id, locale, shipping_address)
  VALUES (v_session, v_region.id, v_region.currency_id, commerce.input_text(p_input -> 'locale', 'locale', 35), v_address)
  RETURNING id INTO v_cart_id;

  IF public.realm_account_id() IS NOT NULL THEN
    PERFORM commerce.customer_cart_attach(v_cart_id, public.realm_account_id());
  END IF;
  PERFORM commerce.cart_recompute(v_cart_id);
  RETURN commerce.store_cart(v_cart_id);
END;
$$;
