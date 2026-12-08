--
-- commerce.cart_taxable_lines: the tax lines each line of a tax context resolves to, sorted by
-- (code, rateId) so they compare equal to the stored ones whatever the order.
-- p_taxables: [{lineId, taxable}]  -- taxable as in tax_rate_match_rank
-- returns [{lineId, lines: [{rateId, code, name, rate}]}]
--
CREATE OR REPLACE FUNCTION "commerce"."cart_taxable_lines"("p_tax_context" jsonb, "p_taxables" jsonb) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'lineId', t ->> 'lineId',
    'lines', CASE WHEN coalesce((p_tax_context ->> 'taxed')::boolean, false) THEN (
      SELECT coalesce(jsonb_agg(l ORDER BY l ->> 'code', l ->> 'rateId'), '[]'::jsonb)
      FROM jsonb_array_elements(commerce.resolve_tax_lines(t -> 'taxable', p_tax_context -> 'address', p_tax_context -> 'regions', p_tax_context -> 'rates')) AS l
    ) ELSE '[]'::jsonb END
  )), '[]'::jsonb)
  FROM jsonb_array_elements(coalesce(p_taxables, '[]'::jsonb)) AS t
$$;
