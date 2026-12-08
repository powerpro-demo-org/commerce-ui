--
-- commerce.customer_address_remember: after an order, keep its shipping address in the customer's book unless an equal
-- one is there already (jsonb equality: same fields, same values). Incomplete addresses are not kept; the first one
-- becomes the default (customer_address_guard).
--
CREATE OR REPLACE FUNCTION "commerce"."customer_address_remember"("p_customer_id" uuid, "p_address" jsonb) RETURNS void
    LANGUAGE "sql" VOLATILE
    AS $$
  INSERT INTO commerce.customer_address (customer_id, address)
  SELECT p_customer_id, p_address
  WHERE p_customer_id IS NOT NULL
    AND commerce.address_is_complete(p_address)
    AND NOT EXISTS (SELECT 1 FROM commerce.customer_address WHERE customer_id = p_customer_id AND address = p_address);
$$;
