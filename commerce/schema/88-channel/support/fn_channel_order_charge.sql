--
-- commerce.channel_order_charge: what an imported line or shipping charge says beyond its amount -- whether that
-- amount includes tax, its discount, its tax lines -- validated against the gross amount, one rule set for both.
--
-- p_value: {isTaxInclusive?, discount?, taxes?: [...]} (channel_order_tax_lines); p_field names it in errors
-- ("items", "shippingMethods"); p_gross: unit price x quantity, or the charge's amount.
-- returns {isTaxInclusive: boolean, subtotal: numeric (the gross net of its tax), discount: numeric (tax-exclusive,
-- whole line), taxes: [{code, name, amount, rate}]} -- what the imported line stores (OMS core D1).
-- CM400 when the taxes exceed a tax-inclusive gross, or the discount the amount before tax.
--
CREATE OR REPLACE FUNCTION "commerce"."channel_order_charge"("p_value" jsonb, "p_field" text, "p_gross" numeric, "p_digits" integer) RETURNS jsonb
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
DECLARE
  v_tax_inclusive boolean := false;
  v_discount numeric := commerce.channel_input_money(p_value -> 'discount', p_field || '.discount', p_digits, 0);
  v_taxes jsonb := commerce.channel_order_tax_lines(p_value -> 'taxes', p_field || '.taxes', p_digits);
  v_tax_total numeric;
  v_net numeric;
BEGIN
  IF p_value ? 'isTaxInclusive' AND jsonb_typeof(p_value -> 'isTaxInclusive') <> 'null' THEN
    IF jsonb_typeof(p_value -> 'isTaxInclusive') <> 'boolean' THEN
      RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s.isTaxInclusive must be a boolean', p_field);
    END IF;
    v_tax_inclusive := (p_value ->> 'isTaxInclusive')::boolean;
  END IF;

  v_tax_total := (SELECT coalesce(sum((t ->> 'amount')::numeric), 0) FROM jsonb_array_elements(v_taxes) t);
  IF v_tax_inclusive AND v_tax_total > p_gross THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s.taxes exceed the tax-inclusive amount', p_field);
  END IF;
  -- (the CASE is computed apart: inside IF, PL/pgSQL would end the condition at the CASE's THEN)
  v_net := p_gross - CASE WHEN v_tax_inclusive THEN v_tax_total ELSE 0 END;
  IF v_discount > v_net THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s.discount exceeds the amount before tax', p_field);
  END IF;

  RETURN jsonb_build_object('isTaxInclusive', v_tax_inclusive, 'subtotal', v_net, 'discount', v_discount, 'taxes', v_taxes);
END;
$$;
