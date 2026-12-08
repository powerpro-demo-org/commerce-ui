--
-- commerce.format_breakdown: an AmountBreakdown as the API shows it (StoreAmounts) -- every field a
-- decimal string with the currency's digits. Expects rounded amounts (a row's formula columns).
--
CREATE OR REPLACE FUNCTION "commerce"."format_breakdown"("p_breakdown" jsonb, "p_digits" integer) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_object_agg(field, commerce.format_money((p_breakdown ->> field)::numeric, p_digits))
  FROM unnest(ARRAY['subtotal', 'discountSubtotal', 'discountTaxTotal', 'discountTotal', 'taxTotal', 'originalTaxTotal', 'total', 'originalTotal']) AS field
$$;
