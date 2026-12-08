--
-- commerce.cart_replace_shipping_adjustments: make the stored shipping-method adjustments equal the
-- promotion actions' addShippingAdjustment entries, replacing only the methods where they differ.
-- Returns how many methods changed.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_replace_shipping_adjustments"("p_cart_id" uuid, "p_actions" jsonb) RETURNS integer
    LANGUAGE "sql" VOLATILE
    AS $$
  WITH wanted_rows AS (
    SELECT (a ->> 'shippingMethodId')::uuid AS method_id, a ->> 'code' AS code, (a ->> 'amount')::numeric AS amount, (a ->> 'isTaxInclusive')::boolean AS is_tax_inclusive
    FROM jsonb_array_elements(coalesce(p_actions, '[]'::jsonb)) AS a
    WHERE a ->> 'action' = 'addShippingAdjustment'
  ),
  wanted AS (
    SELECT sm.id AS method_id,
           coalesce(jsonb_agg(jsonb_build_object('code', w.code, 'amount', w.amount, 'isTaxInclusive', w.is_tax_inclusive)
                              ORDER BY w.code, w.amount) FILTER (WHERE w.method_id IS NOT NULL), '[]'::jsonb) AS adjustments
    FROM commerce.cart_shipping_method sm LEFT JOIN wanted_rows w ON w.method_id = sm.id
    WHERE sm.cart_id = p_cart_id
    GROUP BY sm.id
  ),
  stored AS (
    SELECT sm.id AS method_id,
           coalesce(jsonb_agg(jsonb_build_object('code', a.code, 'amount', a.amount, 'isTaxInclusive', a.is_tax_inclusive)
                              ORDER BY a.code, a.amount) FILTER (WHERE a.id IS NOT NULL), '[]'::jsonb) AS adjustments
    FROM commerce.cart_shipping_method sm LEFT JOIN commerce.cart_shipping_method_adjustment a ON a.shipping_method_id = sm.id
    WHERE sm.cart_id = p_cart_id
    GROUP BY sm.id
  ),
  changed AS (
    SELECT w.method_id FROM wanted w JOIN stored s USING (method_id) WHERE w.adjustments <> s.adjustments
  ),
  removed AS (
    DELETE FROM commerce.cart_shipping_method_adjustment a USING changed c WHERE a.shipping_method_id = c.method_id RETURNING 1
  ),
  inserted AS (
    INSERT INTO commerce.cart_shipping_method_adjustment (shipping_method_id, promotion_id, code, amount, is_tax_inclusive)
    SELECT w.method_id,
           (SELECT p.id FROM commerce.promotion p WHERE p.code = w.code AND p.deleted_at IS NULL),
           w.code, w.amount, w.is_tax_inclusive
    FROM wanted_rows w JOIN changed c ON c.method_id = w.method_id
    RETURNING 1
  )
  SELECT count(*)::integer FROM changed
$$;
