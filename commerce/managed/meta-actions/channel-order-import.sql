-- commerce.channel_order_import: record an order a marketplace took (Amazon, TikTok Shop, ...) as a commerce order, with
-- its amounts as the marketplace charged them (ctx.args {channelId, input}). It reads the payload and writes rows in order; the
-- rules are the rows' own (an order needs a line: its state machine). One transaction; any refusal rolls all of it back.
-- Idempotent on (channel, externalId): importing the same order again answers it as it is ({created: false}) and writes
-- nothing -- later changes on the marketplace (cancel, ship) are separate facts, not re-imports. Concurrent imports of
-- one order serialize on an advisory lock.
-- Written as a draft, then placed (draft -> pending: the row fact order.placed, which reserves its stock -- overselling
-- if need be, the order already happened -- unless the marketplace fulfills it itself, e.g. Amazon FBA). A buyer email
-- matching a customer links the order to them (they see it in their account, read-only). A SKU we don't sell still
-- becomes a line (variant_id NULL, titles from the marketplace) and simply reserves nothing.
-- input: {externalId, currencyCode, placedAt?, shipBy? (the channel's latest-ship date), email?, shippingAddress?: StoreAddress, fulfilledByChannel?,
--         items: [{externalId?, sku?, title, variantTitle?, quantity, unitPrice, isTaxInclusive?, discount?, taxes?}],
--         shippingMethods?: [{name, amount, isTaxInclusive?, discount?, taxes?}] (money as decimal strings; the charge's
--         fields as in channel_order_charge), metadata?: {...the marketplace's own fields, kept for support}}
-- returns {orderId, created, order: StoreOrder}
-- CM400 malformed input / wrong currency, CM404 unknown channel, CM409 channel can't import (channel_require).
declare
  v_channel_id uuid := (ctx -> 'args' ->> 'channelId')::uuid;
  v_input jsonb := ctx -> 'args' -> 'input';
  v_channel commerce.sales_channel;
  v_external_id text;
  v_order_id uuid;
  v_digits integer;
  v_email text;
  v_placed_at timestamptz;
  v_ship_by timestamptz;
  v_by_channel boolean := false;
  v_base timestamptz := clock_timestamp(); -- the lines' created_at keeps them in input order
  v_line record;
  v_sku text;
  v_quantity integer;
  v_price numeric;
  v_charge jsonb;
  v_variant commerce.product_variant;
  v_product commerce.product;
  v_line_id uuid;
begin
  if v_input is null or jsonb_typeof(v_input) <> 'object' then
    raise exception using errcode = 'CM400', message = 'body must be an object';
  end if;
  v_external_id := commerce.input_text(v_input -> 'externalId', 'externalId', 200);
  if v_external_id is null then
    raise exception using errcode = 'CM400', message = 'externalId is required';
  end if;

  -- Already imported -> answered as it is, even if the channel was deactivated since (a retry stays a no-op).
  perform pg_advisory_xact_lock(hashtextextended('commerce.channel_order:' || v_channel_id || ':' || v_external_id, 0));
  select id into v_order_id from commerce."order" where sales_channel_id = v_channel_id and external_id = v_external_id;
  if found then
    return jsonb_build_object('orderId', v_order_id, 'created', false, 'order', commerce.store_order(v_order_id));
  end if;
  v_channel := commerce.channel_require(v_channel_id);

  if lower(commerce.input_text(v_input -> 'currencyCode', 'currencyCode', 3)) is distinct from commerce.currency_code(v_channel.currency_id) then
    raise exception using errcode = 'CM400', message = format('currencyCode must be %s for %s', commerce.currency_code(v_channel.currency_id), v_channel.name);
  end if;
  select decimal_digits into v_digits from commerce.currency where id = v_channel.currency_id;
  if jsonb_typeof(v_input -> 'items') is distinct from 'array' then
    raise exception using errcode = 'CM400', message = 'items must be an array';
  end if;
  if v_input ? 'shippingMethods' and jsonb_typeof(v_input -> 'shippingMethods') not in ('array', 'null') then
    raise exception using errcode = 'CM400', message = 'shippingMethods must be an array';
  end if;
  if v_input ? 'metadata' and jsonb_typeof(v_input -> 'metadata') not in ('object', 'null') then
    raise exception using errcode = 'CM400', message = 'metadata must be an object';
  end if;
  if v_input ? 'fulfilledByChannel' and jsonb_typeof(v_input -> 'fulfilledByChannel') <> 'null' then
    if jsonb_typeof(v_input -> 'fulfilledByChannel') <> 'boolean' then
      raise exception using errcode = 'CM400', message = 'fulfilledByChannel must be a boolean';
    end if;
    v_by_channel := (v_input ->> 'fulfilledByChannel')::boolean;
  end if;
  v_email := lower(commerce.input_text(v_input -> 'email', 'email', 320));
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+$' then
    raise exception using errcode = 'CM400', message = 'email is invalid';
  end if;
  begin
    v_placed_at := commerce.input_text(v_input -> 'placedAt', 'placedAt', 40)::timestamptz;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode = 'CM400', message = 'placedAt must be an ISO timestamp';
  end;
  -- The channel's own latest-ship date (Amazon, Walmart, TikTok Shop send one); without it the channel's promise sets it.
  begin
    v_ship_by := commerce.input_text(v_input -> 'shipBy', 'shipBy', 40)::timestamptz;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode = 'CM400', message = 'shipBy must be an ISO timestamp';
  end;

  insert into commerce."order" (status, sales_channel_id, external_id, region_id, currency_id, email, shipping_address,
                                customer_id, placed_at, ship_by, fulfilled_by_channel, metadata)
  values ('draft', v_channel.id, v_external_id, v_channel.region_id, v_channel.currency_id, v_email,
          commerce.cart_address_from_api(v_input -> 'shippingAddress', 'shippingAddress'),
          (select c.id from commerce.customer c where c.email = v_email),
          coalesce(v_placed_at, now()), v_ship_by, v_by_channel, nullif(v_input -> 'metadata', 'null'::jsonb))
  returning id into v_order_id;

  for v_line in select i as item, n from jsonb_array_elements(v_input -> 'items') with ordinality as x(i, n) loop
    if jsonb_typeof(v_line.item) <> 'object' then
      raise exception using errcode = 'CM400', message = 'items must be objects';
    end if;
    v_sku := commerce.input_text(v_line.item -> 'sku', 'items.sku', 100);
    v_quantity := commerce.input_quantity(v_line.item -> 'quantity', 1);
    v_price := commerce.channel_input_money(v_line.item -> 'unitPrice', 'items.unitPrice', v_digits, null);
    if v_price is null then
      raise exception using errcode = 'CM400', message = 'items.unitPrice is required';
    end if;
    v_charge := commerce.channel_order_charge(v_line.item, 'items', v_price * v_quantity, v_digits);
    v_variant := null;
    v_product := null;
    if v_sku is not null then
      select * into v_variant from commerce.product_variant where sku = v_sku and deleted_at is null order by created_at, id limit 1;
      select * into v_product from commerce.product where id = v_variant.product_id;
    end if;

    insert into commerce.order_line_item (order_id, external_id, variant_id, product_id, product_title, product_handle, variant_title, sku,
                                          options, thumbnail, quantity, unit_price, is_tax_inclusive, created_at, subtotal, discount_subtotal)
    values (v_order_id, commerce.input_text(v_line.item -> 'externalId', 'items.externalId', 200), v_variant.id, v_product.id,
            coalesce(commerce.input_text(v_line.item -> 'title', 'items.title', 500), v_product.title, v_sku, 'Item'),
            v_product.handle,
            coalesce(commerce.input_text(v_line.item -> 'variantTitle', 'items.variantTitle', 500), v_variant.title, ''),
            v_sku,
            case when v_variant.id is null then '{}'::jsonb else commerce.variant_options_text(v_variant.options) end,
            v_product.thumbnail, v_quantity, v_price, (v_charge ->> 'isTaxInclusive')::boolean,
            v_base + v_line.n * interval '1 microsecond', (v_charge ->> 'subtotal')::numeric, (v_charge ->> 'discount')::numeric)
    returning id into v_line_id;
    if (v_charge ->> 'discount')::numeric > 0 then
      insert into commerce.order_line_item_adjustment (item_id, code, amount, is_tax_inclusive)
      values (v_line_id, 'channel_discount', (v_charge ->> 'discount')::numeric, false);
    end if;
    -- A marketplace reports the tax it charged, not a tax before discounts: original_amount = amount.
    insert into commerce.order_line_item_tax_line (item_id, code, name, rate, amount, original_amount)
    select v_line_id, t ->> 'code', t ->> 'name', (t ->> 'rate')::numeric, (t ->> 'amount')::numeric, (t ->> 'amount')::numeric
      from jsonb_array_elements(v_charge -> 'taxes') t;
  end loop;

  for v_line in select m as item, n from jsonb_array_elements(coalesce(nullif(v_input -> 'shippingMethods', 'null'::jsonb), '[]'::jsonb)) with ordinality as x(m, n) loop
    if jsonb_typeof(v_line.item) <> 'object' then
      raise exception using errcode = 'CM400', message = 'shippingMethods must be objects';
    end if;
    v_price := commerce.channel_input_money(v_line.item -> 'amount', 'shippingMethods.amount', v_digits, null);
    if v_price is null then
      raise exception using errcode = 'CM400', message = 'shippingMethods.amount is required';
    end if;
    v_charge := commerce.channel_order_charge(v_line.item, 'shippingMethods', v_price, v_digits);

    insert into commerce.order_shipping_method (order_id, name, amount, is_tax_inclusive, created_at, subtotal, discount_subtotal)
    values (v_order_id, coalesce(commerce.input_text(v_line.item -> 'name', 'shippingMethods.name', 200), 'Shipping'), v_price,
            (v_charge ->> 'isTaxInclusive')::boolean, v_base + v_line.n * interval '1 microsecond',
            (v_charge ->> 'subtotal')::numeric, (v_charge ->> 'discount')::numeric)
    returning id into v_line_id;
    if (v_charge ->> 'discount')::numeric > 0 then
      insert into commerce.order_shipping_method_adjustment (shipping_method_id, code, amount, is_tax_inclusive)
      values (v_line_id, 'channel_discount', (v_charge ->> 'discount')::numeric, false);
    end if;
    insert into commerce.order_shipping_method_tax_line (shipping_method_id, code, name, rate, amount, original_amount)
    select v_line_id, t ->> 'code', t ->> 'name', (t ->> 'rate')::numeric, (t ->> 'amount')::numeric, (t ->> 'amount')::numeric
      from jsonb_array_elements(v_charge -> 'taxes') t;
  end loop;

  update commerce."order" set status = 'pending' where id = v_order_id;
  return jsonb_build_object('orderId', v_order_id, 'created', true, 'order', commerce.store_order(v_order_id));
end
