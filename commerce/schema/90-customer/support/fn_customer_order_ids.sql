--
-- commerce.customer_order_ids: the orders a customer sees -- theirs: checkout gives every storefront order the
-- customer of its email, signed in or not (commerce.customer_for_email).
--
CREATE OR REPLACE FUNCTION "commerce"."customer_order_ids"("p_customer_id" uuid) RETURNS SETOF uuid
    LANGUAGE "sql" STABLE
    AS $$
  SELECT o.id FROM commerce."order" o WHERE o.customer_id = p_customer_id
$$;
