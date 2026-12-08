--
-- commerce.channel_require: a marketplace channel that may take imported orders. CM404 unknown; CM409 the
-- storefront (its orders come from carts), inactive, or missing the region / currency its orders need.
--
CREATE OR REPLACE FUNCTION "commerce"."channel_require"("p_channel_id" uuid) RETURNS "commerce"."sales_channel"
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
  v_channel commerce.sales_channel;
BEGIN
  SELECT * INTO v_channel FROM commerce.sales_channel WHERE id = p_channel_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Sales channel not found';
  END IF;
  IF v_channel.kind = 'storefront' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'The storefront''s orders come from carts, not imports';
  END IF;
  IF NOT v_channel.is_active THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = format('Sales channel %s is inactive', v_channel.name);
  END IF;
  IF v_channel.region_id IS NULL OR v_channel.currency_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = format('Sales channel %s needs a region and a currency', v_channel.name);
  END IF;
  RETURN v_channel;
END;
$$;
