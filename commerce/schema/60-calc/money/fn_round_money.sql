--
-- commerce.round_money: round to a currency's decimal digits, half away from zero
-- (the same as decimal.js ROUND_HALF_UP). `digits` comes from commerce.currency.decimal_digits.
--
CREATE OR REPLACE FUNCTION "commerce"."round_money"("p_value" numeric, "p_digits" integer) RETURNS numeric
    LANGUAGE "sql" IMMUTABLE STRICT PARALLEL SAFE
    AS $$ SELECT round(p_value, p_digits) $$;
