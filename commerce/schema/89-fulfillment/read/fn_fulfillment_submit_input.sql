--
-- commerce.fulfillment_submit_input: what handing a fulfillment to its provider needs -- read before the provider is
-- called (the submit call then writes 'submitted' or 'failed' on the row; its state machine holds it to the rules).
-- returns one of
--   {submitted: true, fulfillment}   submitted before (idempotent: shipped / delivered count too)
--   {input}                          what the adapter sends:
--       {fulfillmentId, providerCode, location: {id, name}, order: {id, displayId, email, externalId, channelKind},
--        shippingAddress: StoreAddress | null, items: [{lineItemId, externalId, sku, productTitle, variantTitle, quantity}]}
-- CM404 unknown; RR409 not submittable -- the state machine's own answer to requested -> submitted
-- (public.meta_state_require: not released yet, canceled or failed). VOLATILE: a condition may lock rows.
--
CREATE OR REPLACE FUNCTION "commerce"."fulfillment_submit_input"("p_fulfillment_id" uuid) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_fulfillment commerce.fulfillment;
BEGIN
  SELECT * INTO v_fulfillment FROM commerce.fulfillment WHERE id = p_fulfillment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Fulfillment not found';
  END IF;
  IF v_fulfillment.status IN ('submitted', 'shipped', 'delivered') THEN
    RETURN jsonb_build_object('submitted', true, 'fulfillment', commerce.fulfillment_admin(p_fulfillment_id));
  END IF;
  PERFORM public.meta_state_require('commerce.fulfillment', p_fulfillment_id, 'submitted');

  RETURN jsonb_build_object('input', (
    SELECT jsonb_build_object(
      'fulfillmentId', v_fulfillment.id,
      'providerCode', commerce.fulfillment_provider_code(v_fulfillment.provider_id),
      'location', jsonb_build_object('id', sl.id, 'name', sl.name),
      'order', jsonb_build_object('id', o.id, 'displayId', o.display_id, 'email', o.email, 'externalId', o.external_id, 'channelKind', c.kind),
      'shippingAddress', commerce.cart_address_to_api(o.shipping_address),
      'items', (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
                 'lineItemId', li.id, 'externalId', li.external_id, 'sku', li.sku,
                 'productTitle', li.product_title, 'variantTitle', li.variant_title, 'quantity', fi.quantity
               ) ORDER BY li.created_at, li.id), '[]'::jsonb)
        FROM commerce.fulfillment_item fi
        JOIN commerce.order_line_item li ON li.id = fi.order_line_item_id
        WHERE fi.fulfillment_id = v_fulfillment.id
      )
    )
    FROM commerce."order" o
    JOIN commerce.sales_channel c ON c.id = o.sales_channel_id
    JOIN commerce.stock_location sl ON sl.id = v_fulfillment.location_id
    WHERE o.id = v_fulfillment.order_id
  ));
END;
$$;
