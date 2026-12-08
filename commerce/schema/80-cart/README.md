# 80-cart — the cart, entirely in the database

```
api/        entry points, one per operation. Each: lock the cart row (FOR UPDATE) -> change ->
            cart_recompute -> return store_cart. One call = one round trip, one transaction.
            cart_get recomputes too (under the lock), so a shopper always sees current prices.
recompute/  reprice lines -> check shipping -> tax lines -> promotions -> adjustments.
            cart_recompute only orchestrates. Every phase writes ONLY what changed, so a
            recompute of an unchanged cart writes nothing.
read/       store_cart (-> StoreCart). The amounts are the rows' own columns, kept by the formulas in
            managed/formulas/ in the write that changes them.
support/    small shared rules: session_cart (the realm session's cart), input validation, address mapping, locking,
            lookups.
```

A cart is its storefront session's (`cart.realm_session_id`, public.realm_session: A5.5): the session's token is the
storefront server's (httpOnly cookie), the platform resolves it, and `commerce.session_cart()` is the session's one open
cart. Signing in upgrades the same session, so the cart stays; `cart_lock_open` then makes it the account's. Business errors raise SQLSTATE CM400 / CM404 / CM409 (the HTTP status
is in the code: the platform's RowRuleError); messages are shown to the caller and never contain " - ".
