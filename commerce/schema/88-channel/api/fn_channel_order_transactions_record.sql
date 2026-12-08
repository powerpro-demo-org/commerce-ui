--
-- commerce.channel_order_transactions_record: write what a marketplace reports about an imported order's money
-- into the ledger (order_transaction) -- what it charged the buyer, the fees it kept, what it refunded. Fee
-- details often arrive days after the order, so this is called whenever they do. Each entry is keyed by the
-- marketplace's own id (externalId) within this order and kind, so reporting it again is a no-op. One marketplace
-- event that holds several fees is several entries: make each externalId distinct (e.g. "<eventId>:<feeType>").
--
-- p_input: [{kind: 'settlement' | 'channel_fee' | 'channel_refund', amount: "12.50" (positive; the sign comes
--            from the kind), externalId, note?, createdAt?}]
-- returns {recorded: n (new rows), payment: store_payment_admin}
-- CM400 malformed input, CM404 no such order, CM409 an order whose money we collect (it comes from captures / refunds).
--
CREATE OR REPLACE FUNCTION "commerce"."channel_order_transactions_record"("p_order_id" uuid, "p_input" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_order commerce."order";
  v_digits integer;
  v_entry jsonb;
  v_kind text;
  v_amount numeric;
  v_external_id text;
  v_created_at timestamptz;
  v_recorded integer := 0;
  v_count integer;
BEGIN
  SELECT * INTO v_order FROM commerce."order" WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Order not found';
  END IF;
  IF (SELECT c.payment_collected_by FROM commerce.sales_channel c WHERE c.id = v_order.sales_channel_id) = 'merchant' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'This order is paid through captures and refunds';
  END IF;
  IF p_input IS NULL OR jsonb_typeof(p_input) <> 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'body must be an array of transactions';
  END IF;
  SELECT decimal_digits INTO v_digits FROM commerce.currency WHERE id = v_order.currency_id;

  FOR v_entry IN SELECT e FROM jsonb_array_elements(p_input) AS e LOOP
    IF jsonb_typeof(v_entry) <> 'object' THEN
      RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'transactions must be objects';
    END IF;
    v_kind := commerce.input_text(v_entry -> 'kind', 'kind', 20);
    IF v_kind IS NULL OR v_kind NOT IN ('settlement', 'channel_fee', 'channel_refund') THEN
      RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'kind must be settlement, channel_fee or channel_refund';
    END IF;
    v_amount := commerce.channel_input_money(v_entry -> 'amount', 'amount', v_digits, NULL);
    IF v_amount IS NULL OR v_amount = 0 THEN
      RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'amount must be more than zero';
    END IF;
    v_external_id := commerce.input_text(v_entry -> 'externalId', 'externalId', 200);
    IF v_external_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'externalId is required (the marketplace''s id for it)';
    END IF;
    BEGIN
      v_created_at := coalesce(commerce.input_text(v_entry -> 'createdAt', 'createdAt', 40)::timestamptz, now());
    EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
      RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'createdAt must be an ISO timestamp';
    END;

    INSERT INTO commerce.order_transaction (order_id, amount, currency_id, kind, external_id, note, created_at)
    VALUES (
      p_order_id,
      CASE WHEN v_kind = 'settlement' THEN v_amount ELSE -v_amount END,
      v_order.currency_id,
      v_kind,
      v_external_id,
      commerce.input_text(v_entry -> 'note', 'note', 200),
      v_created_at
    )
    ON CONFLICT ("order_id", "kind", "external_id") DO NOTHING;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_recorded := v_recorded + v_count;
  END LOOP;

  RETURN jsonb_build_object('recorded', v_recorded, 'payment', commerce.store_payment_admin(p_order_id));
END;
$$;
