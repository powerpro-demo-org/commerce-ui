-- commerce.test_order: a storefront order made for a dry run (design D4: a scenario makes its own data) -- placed through
-- the real checkout: a cart, its lines, the shopper's email and address, a shipping option, the no-charge test
-- provider (system), cart_complete. Inside the run's transaction, so it goes with the rollback; refused outside a dry
-- run (public.is_dry_run), where it would be a real order.
-- ctx.args: {items: [{sku? | variantId?, quantity? (1)}], email? ('delivered@resend.dev': a dry run mails its runner anyway),
--       countryCode? ('us'), shippingAddress? (a test address in the country), shippingOption? (a name; the first offered)}
-- returns {table: 'commerce.order', id, displayId} -- a scenario's start input.
-- CM409 outside a dry run / nothing ships it / no test provider, CM400 no items, CM404 unknown SKU.
declare
  v_country text := lower(coalesce(nullif(ctx -> 'args' ->> 'countryCode', ''), 'us'));
  v_cart uuid;
  v_item jsonb;
  v_variant uuid;
  v_option uuid;
  v_provider uuid;
  v_placed jsonb;
begin
  if not public.is_dry_run() then
    raise exception using errcode = 'CM409', message = 'A test order can only be placed in a dry run';
  end if;
  if jsonb_typeof(ctx -> 'args' -> 'items') is distinct from 'array' or jsonb_array_length(ctx -> 'args' -> 'items') = 0 then
    raise exception using errcode = 'CM400', message = 'A test order needs at least one item';
  end if;

  v_cart := (commerce.cart_create(jsonb_build_object('countryCode', v_country)) ->> 'id')::uuid;
  for v_item in select * from jsonb_array_elements(ctx -> 'args' -> 'items') loop
    v_variant := nullif(v_item ->> 'variantId', '')::uuid;
    if v_variant is null then
      if nullif(v_item ->> 'sku', '') is null then
        raise exception using errcode = 'CM400', message = 'A test order item needs a sku or a variantId';
      end if;
      select id into v_variant from commerce.product_variant where sku = v_item ->> 'sku' and deleted_at is null order by created_at, id limit 1;
      if v_variant is null then
        raise exception using errcode = 'CM404', message = format('There is no product variant with SKU %s', v_item ->> 'sku');
      end if;
    end if;
    perform commerce.cart_add_line_item(v_cart, jsonb_build_object('variantId', v_variant, 'quantity', coalesce((v_item ->> 'quantity')::integer, 1)));
  end loop;

  perform commerce.cart_update(v_cart, jsonb_build_object(
    'email', coalesce(nullif(ctx -> 'args' ->> 'email', ''), 'delivered@resend.dev'),
    'shippingAddress', coalesce(nullif(ctx -> 'args' -> 'shippingAddress', 'null'::jsonb),
      jsonb_build_object('firstName', 'Test', 'lastName', 'Order', 'address1', '1 Market St', 'city', 'San Francisco',
                         'postalCode', '94105', 'provinceCode', 'ca', 'countryCode', v_country))));

  select (o ->> 'id')::uuid into v_option
    from jsonb_array_elements(commerce.cart_shipping_options(v_cart)) with ordinality as x(o, n)
   where ctx -> 'args' ->> 'shippingOption' is null or o ->> 'name' = ctx -> 'args' ->> 'shippingOption'
   order by n limit 1;
  if v_option is null then
    raise exception using errcode = 'CM409', message = case when ctx -> 'args' ->> 'shippingOption' is null then 'No shipping option ships this cart'
                                                          else format('There is no shipping option "%s" for this cart', ctx -> 'args' ->> 'shippingOption') end;
  end if;
  perform commerce.cart_set_shipping_method(v_cart, jsonb_build_object('optionId', v_option));

  select id into v_provider from commerce.payment_provider where code = 'system';
  if v_provider is null then
    raise exception using errcode = 'CM409', message = 'The test payment provider (system) is missing';
  end if;
  perform commerce.cart_payment_session_init(v_cart, jsonb_build_object('providerId', v_provider));
  v_placed := commerce.cart_complete(v_cart, null);
  if not v_placed ? 'order' then
    raise exception using errcode = 'CM409', message = 'The test provider should place the order at once';
  end if;
  return jsonb_build_object('table', 'commerce.order', 'id', v_placed -> 'order' ->> 'id', 'displayId', (v_placed -> 'order' ->> 'displayId')::integer);
end
