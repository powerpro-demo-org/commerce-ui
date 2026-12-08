--
-- commerce.cart_check_shipping: keep shipping methods whose option is live and belongs to the cart's
-- region (refreshing amount and tax-inclusive flag), drop the rest. Writes only what changed; returns
-- how many methods it dropped or updated.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_check_shipping"("p_cart_id" uuid) RETURNS integer
    LANGUAGE "sql" VOLATILE
    AS $$
  WITH cart AS (
    SELECT c.id, c.region_id, r.is_tax_inclusive
    FROM commerce.cart c JOIN commerce.region r ON r.id = c.region_id
    WHERE c.id = p_cart_id
  ),
  methods AS (
    SELECT sm.id,
           o.amount,
           cart.is_tax_inclusive,
           (o.id IS NOT NULL AND o.deleted_at IS NULL AND o.region_id = cart.region_id) AS valid
    FROM commerce.cart_shipping_method sm
    JOIN cart ON sm.cart_id = cart.id
    LEFT JOIN commerce.shipping_option o ON o.id = sm.shipping_option_id
  ),
  dropped AS (
    DELETE FROM commerce.cart_shipping_method sm USING methods m
    WHERE sm.id = m.id AND NOT m.valid
    RETURNING 1
  ),
  refreshed AS (
    UPDATE commerce.cart_shipping_method sm
    SET amount = m.amount, is_tax_inclusive = m.is_tax_inclusive
    FROM methods m
    WHERE sm.id = m.id AND m.valid AND (sm.amount <> m.amount OR sm.is_tax_inclusive <> m.is_tax_inclusive)
    RETURNING 1
  )
  SELECT ((SELECT count(*) FROM dropped) + (SELECT count(*) FROM refreshed))::integer
$$;
