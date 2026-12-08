--
-- commerce.store_order_items: an order's lines as StoreCartLineItem[] (same shape as cart lines), from the snapshot
-- and the lines' stored amounts. p_digits: the currency's.
--
CREATE OR REPLACE FUNCTION "commerce"."store_order_items"("p_order_id" uuid, "p_digits" integer) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', li.id,
    'variantId', li.variant_id,
    'variantTitle', li.variant_title,
    'sku', li.sku,
    'options', li.options,
    'productId', li.product_id,
    'productHandle', li.product_handle,
    'productTitle', li.product_title,
    'thumbnail', li.thumbnail,
    'quantity', li.quantity,
    'unitPrice', commerce.format_money(li.unit_price, p_digits),
    'isTaxInclusive', li.is_tax_inclusive,
    'adjustments', coalesce((
      SELECT jsonb_agg(jsonb_build_object('code', a.code, 'amount', commerce.format_money(commerce.line_adjustment_display(li.is_tax_inclusive, a.is_tax_inclusive, a.amount, li.discount_total, li.discount_subtotal), p_digits)) ORDER BY a.code, a.id)
      FROM commerce.order_line_item_adjustment a WHERE a.item_id = li.id
    ), '[]'::jsonb),
    'totals', commerce.format_breakdown(commerce.row_amounts(to_jsonb(li), ''), p_digits)
  ) ORDER BY li.created_at, li.id), '[]'::jsonb)
  FROM commerce.order_line_item li
  WHERE li.order_id = p_order_id
$$;
