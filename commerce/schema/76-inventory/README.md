# 76-inventory — stock reads

`v_inventory_level` computes what is available per item and location: `stocked_quantity` minus the
reservations (54-reservation) held on it. Nothing stores a reserved counter, so nothing can drift. It also reads what
the Catalog & stock board asks: on hand (available + incoming), days of cover (on hand / `avg_daily_sales`) and whether
it is below its `reorder_point`.

- `inventory_level_refresh_sales()` — every level's `avg_daily_sales` (units shipped from it for orders of the last 28
  days / 28); runs nightly: the schedule fact `inventory.sales_refresh_due` and its sql
  action (`managed/meta-actions/inventory-refresh-sales`), so the job goes with the app.

- `variant_available_quantity(variant)` — how many units of a variant can still be sold; NULL = no limit
  (inventory not managed, or backorders allowed). Used when adding to / changing a cart line.
- `require_variant_stock(variant, quantity)` — CM409 when the cart asks for more than is available.

Holding stock (reservations) happens only at order completion: `85-checkout/order/fn_order_reserve_inventory.sql`.
