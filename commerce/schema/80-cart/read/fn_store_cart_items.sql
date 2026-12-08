--
-- commerce.store_cart_items: a cart's lines as StoreCartLineItem[], display fields joined from the
-- catalog (not copied onto the line).
--
CREATE OR REPLACE FUNCTION "commerce"."store_cart_items"("p_cart_id" uuid, "p_digits" integer) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', li.id,
    'variantId', v.id,
    'variantTitle', v.title,
    'sku', v.sku,
    'options', commerce.variant_options_text(v.options),
    'productId', p.id,
    'productHandle', p.handle,
    'productTitle', p.title,
    'thumbnail', p.thumbnail,
    'quantity', li.quantity,
    'unitPrice', commerce.format_money(li.unit_price, p_digits),
    'isTaxInclusive', li.is_tax_inclusive,
    'adjustments', coalesce((
      SELECT jsonb_agg(jsonb_build_object('code', a.code, 'amount', commerce.format_money(commerce.line_adjustment_display(li.is_tax_inclusive, a.is_tax_inclusive, a.amount, li.discount_total, li.discount_subtotal), p_digits)) ORDER BY a.code, a.id)
      FROM commerce.cart_line_item_adjustment a WHERE a.item_id = li.id
    ), '[]'::jsonb),
    'totals', commerce.format_breakdown(commerce.row_amounts(to_jsonb(li), ''), p_digits)
  ) ORDER BY li.created_at, li.id), '[]'::jsonb)
  FROM commerce.cart_line_item li
  JOIN commerce.product_variant v ON v.id = li.variant_id
  JOIN commerce.product p ON p.id = v.product_id
  WHERE li.cart_id = p_cart_id
$$;
