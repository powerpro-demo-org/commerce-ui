--
-- commerce.from_minor_units: minor units back to the major unit, at the currency's precision.
--
CREATE OR REPLACE FUNCTION "commerce"."from_minor_units"("p_minor" bigint, "p_digits" integer) RETURNS numeric
    LANGUAGE "sql" IMMUTABLE STRICT PARALLEL SAFE
    AS $$ SELECT commerce.round_money(p_minor::numeric / (10::numeric ^ p_digits), p_digits) $$;
