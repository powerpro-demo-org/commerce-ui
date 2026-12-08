--
-- commerce.fulfillment_provider_code: which implementation a fulfillment provider row is ('manual', ...) -- what
-- commerce.fulfillment_submit (managed/meta-actions) dispatches on.
--
CREATE OR REPLACE FUNCTION "commerce"."fulfillment_provider_code"("p_provider_id" uuid) RETURNS text
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$ SELECT code FROM commerce.fulfillment_provider WHERE id = p_provider_id $$;
