--
-- commerce.cart_shipping_options: the live shipping options of the cart's region, by rank, as
-- StoreShippingOption[] {id, name, amount, isTaxInclusive}. CM404 when there is no such cart.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_shipping_options"("p_cart_id" uuid) RETURNS jsonb
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
  v_options jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', o.id,
           'name', o.name,
           'amount', commerce.format_money(o.amount, cur.decimal_digits),
           'isTaxInclusive', r.is_tax_inclusive
         ) ORDER BY o.rank, o.id) FILTER (WHERE o.id IS NOT NULL), '[]'::jsonb)
    INTO v_options
    FROM commerce.cart c
    JOIN commerce.region r ON r.id = c.region_id
    JOIN commerce.currency cur ON cur.id = c.currency_id
    LEFT JOIN commerce.shipping_option o ON o.region_id = c.region_id AND o.deleted_at IS NULL
   WHERE c.id = p_cart_id AND c.deleted_at IS NULL
   GROUP BY c.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Cart not found';
  END IF;
  RETURN v_options;
END;
$$;
