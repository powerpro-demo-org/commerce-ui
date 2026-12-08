--
-- commerce.session_order_ids: the orders the caller's realm session may see -- the ones it placed (its cart's, signed
-- in or not: a guest's order confirmation) and, once signed in, its account's (customer_order_ids).
--
CREATE OR REPLACE FUNCTION "commerce"."session_order_ids"() RETURNS SETOF uuid
    LANGUAGE "sql" STABLE
    AS $$
  SELECT o.id FROM commerce."order" o JOIN commerce.cart c ON c.id = o.cart_id
   WHERE c.realm_session_id = public.realm_session_id()
  UNION
  SELECT commerce.customer_order_ids(public.realm_account_id()) WHERE public.realm_account_id() IS NOT NULL
$$;
