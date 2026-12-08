--
-- commerce.channel_order_tax_lines: an imported line's taxes, validated: [{code, name, amount, rate}] with amount
-- (money, required) and rate (percent, optional -- marketplaces rarely report it). CM400 on a malformed entry.
--
CREATE OR REPLACE FUNCTION "commerce"."channel_order_tax_lines"("p_value" jsonb, "p_field" text, "p_digits" integer) RETURNS jsonb
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
DECLARE
  v_tax jsonb;
  v_rate numeric;
  v_amount numeric;
  v_out jsonb := '[]'::jsonb;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN
    RETURN v_out;
  END IF;
  IF jsonb_typeof(p_value) <> 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s must be an array', p_field);
  END IF;
  FOR v_tax IN SELECT t FROM jsonb_array_elements(p_value) AS t LOOP
    IF jsonb_typeof(v_tax) <> 'object' THEN
      RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s entries must be objects', p_field);
    END IF;
    v_amount := commerce.channel_input_money(v_tax -> 'amount', p_field || '.amount', p_digits, NULL);
    IF v_amount IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s entries need an amount', p_field);
    END IF;
    v_rate := NULL;
    IF v_tax ? 'rate' AND jsonb_typeof(v_tax -> 'rate') <> 'null' THEN
      IF jsonb_typeof(v_tax -> 'rate') <> 'number' THEN
        RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s rate must be a number (percent)', p_field);
      END IF;
      v_rate := (v_tax ->> 'rate')::numeric;
    END IF;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'code', coalesce(commerce.input_text(v_tax -> 'code', p_field || '.code', 100), 'tax'),
      'name', coalesce(commerce.input_text(v_tax -> 'name', p_field || '.name', 200), 'Tax'),
      'amount', v_amount,
      'rate', v_rate
    ));
  END LOOP;
  RETURN v_out;
END;
$$;
