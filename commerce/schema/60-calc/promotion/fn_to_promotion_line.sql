--
-- commerce.to_promotion_line: a cart line or shipping method as promotions see it -- priced WITHOUT any discount, at
-- full precision (its raw_subtotal and raw_original_total).
-- returns PromotionLine: {id, quantity, subtotal, originalTotal, isDiscountable, attributes}
--
CREATE OR REPLACE FUNCTION "commerce"."to_promotion_line"("p_id" uuid, "p_quantity" numeric, "p_subtotal" numeric, "p_original_total" numeric, "p_attributes" jsonb, "p_is_discountable" boolean DEFAULT true) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'id', p_id,
    'quantity', p_quantity,
    'subtotal', p_subtotal,
    'originalTotal', p_original_total,
    'isDiscountable', p_is_discountable,
    'attributes', coalesce(p_attributes, '{}'::jsonb)
  )
$$;
