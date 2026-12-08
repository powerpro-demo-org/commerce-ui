--
-- commerce.equals_at_digits: equality at currency precision (e.g. a computed total vs a payment amount).
--
CREATE OR REPLACE FUNCTION "commerce"."equals_at_digits"("p_a" numeric, "p_b" numeric, "p_digits" integer) RETURNS boolean
    LANGUAGE "sql" IMMUTABLE STRICT PARALLEL SAFE
    AS $$ SELECT commerce.round_money(p_a, p_digits) = commerce.round_money(p_b, p_digits) $$;
