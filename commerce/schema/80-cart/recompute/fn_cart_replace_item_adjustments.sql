--
-- commerce.cart_replace_item_adjustments: make the stored line adjustments equal the promotion actions'
-- addItemAdjustment entries, replacing only the lines where they differ. Returns how many lines changed.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_replace_item_adjustments"("p_cart_id" uuid, "p_actions" jsonb) RETURNS integer
    LANGUAGE "sql" VOLATILE
    AS $$
  WITH wanted_rows AS (
    SELECT (a ->> 'itemId')::uuid AS item_id, a ->> 'code' AS code, (a ->> 'amount')::numeric AS amount, (a ->> 'isTaxInclusive')::boolean AS is_tax_inclusive
    FROM jsonb_array_elements(coalesce(p_actions, '[]'::jsonb)) AS a
    WHERE a ->> 'action' = 'addItemAdjustment'
  ),
  wanted AS (
    SELECT li.id AS item_id,
           coalesce(jsonb_agg(jsonb_build_object('code', w.code, 'amount', w.amount, 'isTaxInclusive', w.is_tax_inclusive)
                              ORDER BY w.code, w.amount) FILTER (WHERE w.item_id IS NOT NULL), '[]'::jsonb) AS adjustments
    FROM commerce.cart_line_item li LEFT JOIN wanted_rows w ON w.item_id = li.id
    WHERE li.cart_id = p_cart_id
    GROUP BY li.id
  ),
  stored AS (
    SELECT li.id AS item_id,
           coalesce(jsonb_agg(jsonb_build_object('code', a.code, 'amount', a.amount, 'isTaxInclusive', a.is_tax_inclusive)
                              ORDER BY a.code, a.amount) FILTER (WHERE a.id IS NOT NULL), '[]'::jsonb) AS adjustments
    FROM commerce.cart_line_item li LEFT JOIN commerce.cart_line_item_adjustment a ON a.item_id = li.id
    WHERE li.cart_id = p_cart_id
    GROUP BY li.id
  ),
  changed AS (
    SELECT w.item_id FROM wanted w JOIN stored s USING (item_id) WHERE w.adjustments <> s.adjustments
  ),
  removed AS (
    DELETE FROM commerce.cart_line_item_adjustment a USING changed c WHERE a.item_id = c.item_id RETURNING 1
  ),
  inserted AS (
    INSERT INTO commerce.cart_line_item_adjustment (item_id, promotion_id, code, amount, is_tax_inclusive)
    SELECT w.item_id,
           (SELECT p.id FROM commerce.promotion p WHERE p.code = w.code AND p.deleted_at IS NULL),
           w.code, w.amount, w.is_tax_inclusive
    FROM wanted_rows w JOIN changed c ON c.item_id = w.item_id
    RETURNING 1
  )
  SELECT count(*)::integer FROM changed
$$;
