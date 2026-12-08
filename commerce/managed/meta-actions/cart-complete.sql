-- commerce.cart_complete: place the order of a cart its caller has found and locked (ctx.args {cartId, authorization}). One
-- transaction; any refusal rolls all of it back. It only writes rows in order -- the rules are the rows' own:
--   recompute (prices / promotions as of now) -> record the authorization, if given -> require payable (details and a
--   live payment session for exactly this total) -> not authorized yet? answer what paying needs instead ->
--   the order as a draft, its lines copied from the cart (cart and order are documents: line_of) with the amounts the
--   cart's formulas computed (a line's subtotal and discount, each tax line's amount; the order's totals are its own
--   formulas, summed as the lines are written) -> promotion usage ->
--   the payment collection and the order's payment -> draft -> pending (its state machine checks the order: lines, an
--   address, paid in full; it locks the lines; the row fact order.placed reserves the stock and starts the Order
--   Process) -> the cart completed -> the shipping address kept for a signed-in customer.
-- The order's customer: the signed-in one, else the one of its email (commerce.customer_for_email): the shopper emails
-- reach them there (template/subscriptions/shopper-*).
-- returns {order: StoreOrder, authorizationUsed} or {paymentRequired: checkout_payment_request}.
-- Idempotent: a completed cart answers with its order (order.cart_id is unique).
declare
  v_cart commerce.cart;
  v_authorization jsonb := nullif(ctx -> 'args' -> 'authorization', 'null'::jsonb);
  v_session commerce.payment_session;
  v_order_id uuid;
  v_items jsonb;
  v_methods jsonb;
begin
  select * into v_cart from commerce.cart where id = (ctx -> 'args' ->> 'cartId')::uuid;
  if v_cart.completed_at is not null then
    select id into v_order_id from commerce."order" where cart_id = v_cart.id;
    return jsonb_build_object(
      'order', commerce.store_order(v_order_id),
      'authorizationUsed', exists (
        select 1 from commerce.payment p
         where p.order_id = v_order_id and p.data ->> 'reference' = v_authorization ->> 'reference'));
  end if;

  perform commerce.cart_recompute(v_cart.id);
  if v_authorization is not null then
    perform commerce.payment_session_authorize(v_cart.id, v_authorization);
  end if;
  v_session := commerce.checkout_require_payable(v_cart.id);
  if v_session.status <> 'authorized' then
    return jsonb_build_object('paymentRequired', commerce.checkout_payment_request(v_session.id));
  end if;

  -- The draft: the order, then its lines. Cart line ids map to new order line ids up front, so the lines' own lines
  -- (tax lines, adjustments) copy with plain INSERT ... SELECT.
  insert into commerce."order" (status, sales_channel_id, cart_id, customer_id, region_id, currency_id, locale,
                                email, shipping_address, billing_address, attribution)
  select 'draft', sc.id, c.id, coalesce(c.customer_id, commerce.customer_for_email(c.email)), c.region_id, c.currency_id, c.locale, c.email, c.shipping_address,
         c.billing_address, c.attribution
    from commerce.cart c
    join commerce.sales_channel sc on sc.kind = 'storefront'
   where c.id = v_cart.id
  returning id into v_order_id;

  select coalesce(jsonb_object_agg(li.id::text, gen_random_uuid()), '{}'::jsonb) into v_items
    from commerce.cart_line_item li where li.cart_id = v_cart.id;
  select coalesce(jsonb_object_agg(sm.id::text, gen_random_uuid()), '{}'::jsonb) into v_methods
    from commerce.cart_shipping_method sm where sm.cart_id = v_cart.id;

  insert into commerce.order_line_item (id, order_id, variant_id, product_id, product_title, product_handle, variant_title, sku,
                                        options, thumbnail, quantity, unit_price, is_tax_inclusive, created_at,
                                        subtotal, discount_subtotal)
  select (v_items ->> li.id::text)::uuid, v_order_id, v.id, p.id, p.title, p.handle, v.title, v.sku,
         commerce.variant_options_text(v.options), p.thumbnail, li.quantity, li.unit_price, li.is_tax_inclusive, li.created_at,
         li.subtotal, li.discount_subtotal
    from commerce.cart_line_item li
    join commerce.product_variant v on v.id = li.variant_id
    join commerce.product p on p.id = v.product_id
   where li.cart_id = v_cart.id;
  insert into commerce.order_line_item_tax_line (item_id, tax_rate_id, code, name, rate, amount, original_amount)
  select (v_items ->> t.item_id::text)::uuid, t.tax_rate_id, t.code, t.name, t.rate, t.amount, t.original_amount
    from commerce.cart_line_item_tax_line t
   where v_items ? t.item_id::text;
  insert into commerce.order_line_item_adjustment (item_id, promotion_id, code, amount, is_tax_inclusive)
  select (v_items ->> a.item_id::text)::uuid, a.promotion_id, a.code, a.amount, a.is_tax_inclusive
    from commerce.cart_line_item_adjustment a where v_items ? a.item_id::text;
  insert into commerce.order_shipping_method (id, order_id, shipping_option_id, name, amount, is_tax_inclusive, created_at,
                                              subtotal, discount_subtotal)
  select (v_methods ->> sm.id::text)::uuid, v_order_id, sm.shipping_option_id, o.name, sm.amount, sm.is_tax_inclusive, sm.created_at,
         sm.subtotal, sm.discount_subtotal
    from commerce.cart_shipping_method sm
    join commerce.shipping_option o on o.id = sm.shipping_option_id
   where sm.cart_id = v_cart.id;
  insert into commerce.order_shipping_method_tax_line (shipping_method_id, tax_rate_id, code, name, rate, amount, original_amount)
  select (v_methods ->> t.shipping_method_id::text)::uuid, t.tax_rate_id, t.code, t.name, t.rate, t.amount, t.original_amount
    from commerce.cart_shipping_method_tax_line t
   where v_methods ? t.shipping_method_id::text;
  insert into commerce.order_shipping_method_adjustment (shipping_method_id, promotion_id, code, amount, is_tax_inclusive)
  select (v_methods ->> a.shipping_method_id::text)::uuid, a.promotion_id, a.code, a.amount, a.is_tax_inclusive
    from commerce.cart_shipping_method_adjustment a where v_methods ? a.shipping_method_id::text;

  perform commerce.order_register_promotion_usage(v_order_id);
  update commerce.payment_collection set order_id = v_order_id where cart_id = v_cart.id;
  insert into commerce.payment (order_id, collection_id, session_id, provider_id, amount, currency_id, data)
  select v_order_id, s.collection_id, s.id, s.provider_id, s.amount, s.currency_id, s.data
    from commerce.payment_session s where s.id = v_session.id;

  update commerce."order" set status = 'pending' where id = v_order_id;

  update commerce.cart set completed_at = now() where id = v_cart.id;
  perform commerce.customer_address_remember(v_cart.customer_id, v_cart.shipping_address);
  return jsonb_build_object('order', commerce.store_order(v_order_id), 'authorizationUsed', v_authorization is not null);
end
