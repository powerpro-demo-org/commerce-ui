--
-- commerce.payment_provider_code: which implementation a payment provider row is ('stripe', 'system', ...) -- what
-- commerce's actions dispatch on ('stripe': the stripe connector, managed/meta-actions) and what SQL settles itself
-- ('system').
--
CREATE OR REPLACE FUNCTION "commerce"."payment_provider_code"("p_provider_id" uuid) RETURNS text
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$ SELECT code FROM commerce.payment_provider WHERE id = p_provider_id $$;
