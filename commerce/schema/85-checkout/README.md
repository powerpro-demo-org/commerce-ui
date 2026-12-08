# 85-checkout — from cart to order

```
api/      cart_checkout_options (shipping options + payment providers), cart_payment_session_init,
          cart_payment_session_attach (keep provider state, e.g. the Stripe Checkout Session),
          cart_complete (place the order: finds and locks the cart, then the sql meta_action commerce.cart_complete --
          managed/meta-actions/cart-complete.sql, the whole flow), order_get (confirmation). One call = one round trip.
order/    what placing an order uses: order_register_promotion_usage (conditional UPDATEs on promotion.used /
          campaign_budget.used; order_promotion_usage and order_budget_usage say what to add). Stock is reserved by
          the consequence of order.placed (managed/meta-actions/reserve-on-placed: order_reserve_inventory).
read/     store_order* (StoreOrder; amounts are the order's own columns: each line's, written when it is captured,
          and the totals, its formulas in managed/formulas/ -- row_amounts names them for the API); store_payment_session (in StoreCart).
          The shopper's order emails are subscriptions (template/subscriptions/shopper-*).
payment/  payment_session_authorize (record a verified provider authorization, inside cart_complete);
          checkout_payment_request (what Node needs to send the shopper to the provider).
support/  checkout_require_payable -- what a cart needs before it can be paid for and become an order;
          order_lock (the one lock order: order -> fulfillments -> payment -> inventory levels).
          An order's rules for every writer are declarations, not code: managed/state-machines/order.json (draft ->
          pending -> canceled and their conditions; fulfillment_released_at and cancel_requested_at set once) and the
          CHECKs in 52-order.sql (A2b of backlog/docs/plans/2026-11-01-a2-platform-rules-plan.zh.md).
          What a change sets off, same transaction as the write, is a sql meta_action (A2c): managed/meta-actions/
          order-on-canceled (fulfillments canceled, payment released + a pending void), order-on-released (each
          waiting fulfillment released; the order completes when the state machine allows it).
```

`cart_complete` is one transaction: any CM409 (not ready, out of stock, promotion exhausted, total no
longer matches the authorized amount) rolls back the order, the reservations and the usage counters.
Completing a completed cart returns the same order.

Payment: the no-charge test provider (code `system`, sample data) authorizes when chosen, so `cart_complete`
places the order in one call. Any other provider leaves the session `pending` and `cart_complete` answers
`{paymentRequired}`; the storefront's js action `commerce.storefront_checkout_start` sends the shopper to the
provider (Stripe: a hosted Checkout Session with manual capture). Back from it (`commerce.storefront_checkout_return`)
or by Stripe's webhook, `commerce.stripe_checkout_session_complete` reads the authorization from Stripe outside any
transaction and places the order with it (`checkout_session_complete` -> `payment_session_complete_cart`). If that
fails, or the order was already paid by another authorization (`authorizationUsed: false`), the script voids the
authorization -- the only compensation in checkout.

Whose cart: every api function takes the cart's id. On the storefront (the public door, A5.5) the actions
`managed/meta-actions/storefront-*.sql` pass `commerce.session_cart()` -- the open cart of the caller's realm session --
so a request never names a cart.
