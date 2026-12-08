--
-- commerce.cart_promotion_candidates: the promotions that may apply to a cart right now, shaped for
-- promotion_actions -- the codes entered on the cart plus every automatic promotion; active, live,
-- inside their campaign window, and (for a spend budget) budgeted in the cart's currency.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_promotion_candidates"("p_cart_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'code', p.code,
    'isTaxInclusive', p.is_tax_inclusive,
    'limit', p."limit",
    'used', p.used,
    'rules', coalesce((
      SELECT jsonb_agg(jsonb_build_object('attribute', r.attribute, 'operator', r.operator, 'values', to_jsonb(r."values")))
      FROM commerce.promotion_rule r WHERE r.promotion_id = p.id AND r.scope = 'eligibility'
    ), '[]'::jsonb),
    'budget', CASE WHEN b."limit" IS NOT NULL THEN jsonb_build_object('type', b.type, 'limit', b."limit", 'used', b.used) END,
    'method', jsonb_build_object(
      'type', m.type,
      'value', m.value,
      'target', m.target,
      'allocation', m.allocation,
      'maxQuantity', m.max_quantity,
      'currencyCode', commerce.currency_code(m.currency_id),
      'targetRules', coalesce((
        SELECT jsonb_agg(jsonb_build_object('attribute', r.attribute, 'operator', r.operator, 'values', to_jsonb(r."values")))
        FROM commerce.promotion_rule r WHERE r.promotion_id = p.id AND r.scope = 'target'
      ), '[]'::jsonb)
    )
  )), '[]'::jsonb)
  FROM commerce.cart c
  JOIN commerce.promotion p ON p.deleted_at IS NULL AND p.status = 'active'
  JOIN commerce.promotion_application_method m ON m.promotion_id = p.id
  LEFT JOIN commerce.campaign_budget b ON b.campaign_id = p.campaign_id
  WHERE c.id = p_cart_id
    AND (p.is_automatic OR EXISTS (SELECT 1 FROM commerce.cart_promotion cp WHERE cp.cart_id = c.id AND cp.promotion_id = p.id))
    AND commerce.in_campaign_window(p.campaign_id, now())
    -- A spend budget is kept in one currency; it cannot meter discounts in another.
    AND (b.type IS DISTINCT FROM 'spend' OR b.currency_id = c.currency_id)
$$;
