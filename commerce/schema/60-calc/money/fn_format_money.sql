--
-- commerce.format_money: an amount as the API shows it -- a decimal string with exactly the
-- currency's digits ("23.00", "22.50", "3500"), rounded half away from zero.
--
CREATE OR REPLACE FUNCTION "commerce"."format_money"("p_value" numeric, "p_digits" integer) RETURNS text
    LANGUAGE "sql" IMMUTABLE STRICT PARALLEL SAFE
    AS $$ SELECT commerce.round_money(p_value, p_digits)::text $$;
