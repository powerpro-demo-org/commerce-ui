--
-- commerce.customer_get: the signed-in customer (public.realm_account_id()) as StoreCustomer, or NULL when the session
-- is anonymous (signed out is not an error). The storefront's query "Storefront: me" (managed/queries).
--
CREATE OR REPLACE FUNCTION "commerce"."customer_get"() RETURNS jsonb
    LANGUAGE "sql" STABLE
    AS $$ SELECT commerce.store_customer(public.realm_account_id()) $$;
