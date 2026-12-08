--
-- commerce.to_minor_units: integer amount in the currency's smallest unit (what payment providers expect).
--
CREATE OR REPLACE FUNCTION "commerce"."to_minor_units"("p_value" numeric, "p_digits" integer) RETURNS bigint
    LANGUAGE "sql" IMMUTABLE STRICT PARALLEL SAFE
    AS $$ SELECT (commerce.round_money(p_value, p_digits) * (10::numeric ^ p_digits))::bigint $$;
