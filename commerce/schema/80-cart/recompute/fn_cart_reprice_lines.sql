--
-- commerce.cart_reprice_lines: select each line's current unit price (select_price, quantity tiers
-- included) and the region's tax-inclusive flag; drop lines whose variant can no longer be bought
-- here (unsellable, or unpriced in the cart's currency). Writes only what changed; returns how many
-- lines it dropped or updated.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_reprice_lines"("p_cart_id" uuid) RETURNS integer
    LANGUAGE "sql" VOLATILE
    AS $$
  WITH cart AS (
    SELECT c.id, c.currency_id, c.region_id, r.is_tax_inclusive
    FROM commerce.cart c JOIN commerce.region r ON r.id = c.region_id
    WHERE c.id = p_cart_id
  ),
  priced AS (
    SELECT li.id,
           cart.is_tax_inclusive,
           CASE WHEN commerce.variant_sellable(li.variant_id) THEN
             (commerce.select_price(
               commerce.price_candidates(li.variant_id, cart.currency_id),
               commerce.currency_code(cart.currency_id),
               li.quantity,
               jsonb_build_object('region_id', cart.region_id)
             ) ->> 'amount')::numeric
           END AS unit_price
    FROM commerce.cart_line_item li JOIN cart ON li.cart_id = cart.id
  ),
  dropped AS (
    DELETE FROM commerce.cart_line_item li USING priced p
    WHERE li.id = p.id AND p.unit_price IS NULL
    RETURNING 1
  ),
  repriced AS (
    UPDATE commerce.cart_line_item li
    SET unit_price = p.unit_price, is_tax_inclusive = p.is_tax_inclusive
    FROM priced p
    WHERE li.id = p.id AND p.unit_price IS NOT NULL
      AND (li.unit_price <> p.unit_price OR li.is_tax_inclusive <> p.is_tax_inclusive)
    RETURNING 1
  )
  SELECT ((SELECT count(*) FROM dropped) + (SELECT count(*) FROM repriced))::integer
$$;
