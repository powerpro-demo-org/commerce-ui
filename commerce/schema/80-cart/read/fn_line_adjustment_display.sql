--
-- commerce.line_adjustment_display(p_line_inclusive, p_adjustment_inclusive, p_amount, p_discount_total, p_discount_subtotal):
-- a line adjustment's amount in the line's own basis, which is what the shopper reads next to the line's price
-- (StoreCartAdjustment.amount: "tax-inclusive iff the line is"). A promotion takes its percentage off the net price, so a
-- tax-inclusive line (a market that shows prices with tax) carries an adjustment that is not. The conversion is the line's
-- own: its discount with tax over its discount without it, the same for every adjustment on the line, whatever its tax
-- lines are. Unchanged when both are on the same basis, or the line has no discount to take the ratio from.
--
CREATE OR REPLACE FUNCTION "commerce"."line_adjustment_display"("p_line_inclusive" boolean, "p_adjustment_inclusive" boolean, "p_amount" numeric, "p_discount_total" numeric, "p_discount_subtotal" numeric) RETURNS numeric
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    WHEN p_line_inclusive = p_adjustment_inclusive OR coalesce(p_discount_total, 0) = 0 OR coalesce(p_discount_subtotal, 0) = 0 THEN p_amount
    WHEN p_line_inclusive THEN p_amount * p_discount_total / p_discount_subtotal
    ELSE p_amount * p_discount_subtotal / p_discount_total
  END
$$;
