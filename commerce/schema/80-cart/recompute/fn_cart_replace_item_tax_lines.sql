--
-- commerce.cart_replace_item_tax_lines: resolve every cart line's tax lines and replace the stored
-- ones of the lines where they differ. Returns how many lines changed.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_replace_item_tax_lines"("p_cart_id" uuid) RETURNS integer
    LANGUAGE "sql" VOLATILE
    AS $$
  WITH wanted AS (
    SELECT (w ->> 'lineId')::uuid AS item_id, w -> 'lines' AS lines
    FROM jsonb_array_elements(commerce.cart_taxable_lines(
      commerce.cart_tax_context(p_cart_id),
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'lineId', li.id,
                'taxable', jsonb_build_object('kind', 'item', 'productId', p.id, 'productTypeId', p.type_id))), '[]'::jsonb)
         FROM commerce.cart_line_item li
         JOIN commerce.product_variant v ON v.id = li.variant_id
         JOIN commerce.product p ON p.id = v.product_id
        WHERE li.cart_id = p_cart_id)
    )) AS w
  ),
  stored AS (
    SELECT li.id AS item_id,
           coalesce(jsonb_agg(jsonb_build_object('rateId', t.tax_rate_id, 'code', t.code, 'name', t.name, 'rate', t.rate)
                              ORDER BY t.code, t.tax_rate_id) FILTER (WHERE t.id IS NOT NULL), '[]'::jsonb) AS lines
    FROM commerce.cart_line_item li
    LEFT JOIN commerce.cart_line_item_tax_line t ON t.item_id = li.id
    WHERE li.cart_id = p_cart_id
    GROUP BY li.id
  ),
  changed AS (
    SELECT w.item_id, w.lines FROM wanted w JOIN stored s USING (item_id) WHERE w.lines <> s.lines
  ),
  removed AS (
    DELETE FROM commerce.cart_line_item_tax_line t USING changed c WHERE t.item_id = c.item_id RETURNING 1
  ),
  inserted AS (
    INSERT INTO commerce.cart_line_item_tax_line (item_id, tax_rate_id, code, name, rate)
    SELECT c.item_id, (l ->> 'rateId')::uuid, l ->> 'code', l ->> 'name', (l ->> 'rate')::numeric
    FROM changed c, jsonb_array_elements(c.lines) AS l
    RETURNING 1
  )
  SELECT count(*)::integer FROM changed
$$;
