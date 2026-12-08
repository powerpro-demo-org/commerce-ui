--
-- commerce.store_order_payment: where an order's money stands, for the shopper (StoreOrderPayment).
--   {status, captured, refunded}  -- money strings
--
CREATE OR REPLACE FUNCTION "commerce"."store_order_payment"("p_order_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'status', v.status,
    'captured', commerce.format_money(v.captured, v.digits),
    'refunded', commerce.format_money(v.refunded, v.digits)
  )
  FROM commerce.v_order_payment v WHERE v.order_id = p_order_id
$$;
