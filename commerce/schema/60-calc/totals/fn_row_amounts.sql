--
-- commerce.row_amounts: the stored amounts of a cart or an order, a line or a shipping method as an AmountBreakdown
-- (camelCase numbers) -- p_row = to_jsonb(the row), p_prefix the columns' prefix ('' for a line, 'items_' / 'shipping_'
-- / '' for a cart or an order). The amounts are the row's own columns (kept by the formulas in managed/formulas/, an
-- order line's written by the capture too); this only renames them. format_breakdown turns it into the API's strings.
--
CREATE OR REPLACE FUNCTION "commerce"."row_amounts"("p_row" jsonb, "p_prefix" text) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'subtotal', p_row -> (p_prefix || 'subtotal'),
    'discountSubtotal', p_row -> (p_prefix || 'discount_subtotal'),
    'discountTaxTotal', p_row -> (p_prefix || 'discount_tax_total'),
    'discountTotal', p_row -> (p_prefix || 'discount_total'),
    'taxTotal', p_row -> (p_prefix || 'tax_total'),
    'originalTaxTotal', p_row -> (p_prefix || 'original_tax_total'),
    'total', p_row -> (p_prefix || 'total'),
    'originalTotal', p_row -> (p_prefix || 'original_total')
  )
$$;
