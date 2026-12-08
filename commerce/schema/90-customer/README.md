# 90-customer — shoppers' own accounts

```
api/      customer_get, customer_orders, customer_order (the storefront's queries: "me", "my orders", "order"),
          customer_order_cancel_request (the action commerce.storefront_order_cancel). One call = one round trip.
read/     store_customer (StoreCustomer), store_customer_addresses, store_order_summary (StoreOrderSummary).
guard/    customer_address_guard / _promote: an address's rules for every writer (complete, one default).
support/  customer_require (CM401), customer_order_ids (an account's orders), session_order_ids (a session's: the ones
          it placed, and its account's), customer_cart_attach, customer_address_remember, customer_for_email (checkout).
```

The customer table is the account table of the realm storefront (managed/realms/storefront.json, A5.5): the platform
signs shoppers in (a code mailed to the address; the first sign-in adds the row) and keeps their sessions; SQL reads who
is calling with public.realm_session_id() / realm_account_id(). Every storefront order has a customer: checkout finds or
adds the one of the order's email (`customer_for_email`), so a shopper signing in with that email sees their guest orders
too, and the shopper emails reach the account (A5.4). The profile and address book are written by the door's forms
(managed/forms/storefront-*) under RLS: a session only its own account's rows (48-customer.sql).
