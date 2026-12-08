--
-- commerce.store_customer_addresses: a customer's address book as the API returns it -- the default first,
-- then the most recently used or edited.  [{id, isDefault, address: StoreAddress}]
--
CREATE OR REPLACE FUNCTION "commerce"."store_customer_addresses"("p_customer_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(
    jsonb_build_object('id', a.id, 'isDefault', a.is_default, 'address', commerce.cart_address_to_api(a.address))
    ORDER BY a.is_default DESC, a.updated_at DESC, a.id
  ), '[]'::jsonb)
  FROM commerce.customer_address a
  WHERE a.customer_id = p_customer_id
$$;
