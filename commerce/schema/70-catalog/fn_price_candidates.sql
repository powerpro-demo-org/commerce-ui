--
-- commerce.price_candidates: a variant's live prices in one currency, with their rules, shaped for
-- select_price: [{id, currencyCode, amount, minQuantity, maxQuantity, rules: [{attribute, operator, value}]}].
-- Shared by the catalog read and the cart recompute.
--
CREATE OR REPLACE FUNCTION "commerce"."price_candidates"("p_variant_id" uuid, "p_currency_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'currencyCode', commerce.currency_code(p.currency_id),
    'amount', p.amount,
    'minQuantity', p.min_quantity,
    'maxQuantity', p.max_quantity,
    'rules', coalesce((
      SELECT jsonb_agg(jsonb_build_object('attribute', pr.attribute, 'operator', pr.operator, 'value', pr.value))
      FROM commerce.price_rule pr
      WHERE pr.price_id = p.id
    ), '[]'::jsonb)
  )), '[]'::jsonb)
  FROM commerce.price p
  WHERE p.variant_id = p_variant_id AND p.currency_id = p_currency_id AND p.deleted_at IS NULL
$$;
