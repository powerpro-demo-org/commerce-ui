--
-- commerce.store_customer: a customer as the API returns it (StoreCustomer), or NULL.
--   {id, email, firstName, lastName, phone, addresses}  -- addresses: store_customer_addresses (a short list)
--
CREATE OR REPLACE FUNCTION "commerce"."store_customer"("p_customer_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object('id', c.id, 'email', c.email, 'firstName', c.first_name, 'lastName', c.last_name, 'phone', c.phone,
                            'addresses', commerce.store_customer_addresses(c.id))
  FROM commerce.customer c WHERE c.id = p_customer_id
$$;
