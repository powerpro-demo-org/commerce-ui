--
-- commerce.cart_replace_shipping_tax_lines: resolve every cart shipping method's tax lines and replace
-- the stored ones of the methods where they differ. Returns how many methods changed.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_replace_shipping_tax_lines"("p_cart_id" uuid) RETURNS integer
    LANGUAGE "sql" VOLATILE
    AS $$
  WITH wanted AS (
    SELECT (w ->> 'lineId')::uuid AS method_id, w -> 'lines' AS lines
    FROM jsonb_array_elements(commerce.cart_taxable_lines(
      commerce.cart_tax_context(p_cart_id),
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'lineId', sm.id,
                'taxable', jsonb_build_object('kind', 'shipping', 'shippingOptionId', sm.shipping_option_id))), '[]'::jsonb)
         FROM commerce.cart_shipping_method sm
        WHERE sm.cart_id = p_cart_id)
    )) AS w
  ),
  stored AS (
    SELECT sm.id AS method_id,
           coalesce(jsonb_agg(jsonb_build_object('rateId', t.tax_rate_id, 'code', t.code, 'name', t.name, 'rate', t.rate)
                              ORDER BY t.code, t.tax_rate_id) FILTER (WHERE t.id IS NOT NULL), '[]'::jsonb) AS lines
    FROM commerce.cart_shipping_method sm
    LEFT JOIN commerce.cart_shipping_method_tax_line t ON t.shipping_method_id = sm.id
    WHERE sm.cart_id = p_cart_id
    GROUP BY sm.id
  ),
  changed AS (
    SELECT w.method_id, w.lines FROM wanted w JOIN stored s USING (method_id) WHERE w.lines <> s.lines
  ),
  removed AS (
    DELETE FROM commerce.cart_shipping_method_tax_line t USING changed c WHERE t.shipping_method_id = c.method_id RETURNING 1
  ),
  inserted AS (
    INSERT INTO commerce.cart_shipping_method_tax_line (shipping_method_id, tax_rate_id, code, name, rate)
    SELECT c.method_id, (l ->> 'rateId')::uuid, l ->> 'code', l ->> 'name', (l ->> 'rate')::numeric
    FROM changed c, jsonb_array_elements(c.lines) AS l
    RETURNING 1
  )
  SELECT count(*)::integer FROM changed
$$;
