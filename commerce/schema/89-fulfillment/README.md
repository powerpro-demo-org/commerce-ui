# 89-fulfillment — where an order ships from, and the provider's facts about it

```
allocate/ order_reserve_inventory (in the transaction that places an order: a fulfillment per location, an item per
          line, the reservations), allocation_plan (which location each line ships from), allocation_candidates
          (the channel's locations, best first by location_priority), allocation_line_needs (line x inventory item).
api/      fulfillment_reroute (another location: a procedure -- its own policy is "the new location has it in stock";
          every rule is on the rows).
guard/    reservation_guard (stock is held where its fulfillment ships from). A fulfillment's own rules are declarations:
          managed/state-machines/fulfillment.json (born requested at a candidate location; only the lifecycle's status
          changes; requested -> submitted needs the order released) and the tracking CHECKs in 58-fulfillment.sql.
          What a change sets off, same transaction, is a sql meta_action (A2c): managed/meta-actions/
          fulfillment-on-shipped (stock off the shelf, reservations gone, the order completes when it may),
          fulfillment-on-canceled (reservations freed, same).
read/     fulfillment_submit_input (what the submit call sends its provider, which then writes 'submitted' / 'failed'),
          fulfillment_admin (staff / process view), store_order_fulfillments (StoreOrder.fulfillments),
          fulfillment_reroute_options (+ v_fulfillment_reroute_option, for form dropdowns), v_fulfillment_admin
          (the Fulfillments dockview).
support/  fulfillment_lock (order_lock, then the fulfillment), fulfillment_location_shortfall, input_timestamp.
```

An order ships as one `fulfillment` per stock location, each handed to that location's `fulfillment_provider`
(code `manual` = staff mark it shipped in the Fulfillments view; Goodcang / Amazon MCF adapters in Node, OMS O3 / O4).
Locations are chosen when the order is placed: the first of the channel's locations (`sales_channel_location`, ranked
by `location_priority`) that has the whole order, else line by line (a line never splits), else backorder at the
best one (or CM409). A channel with no locations listed sells from all of them.

Lifecycle: `requested` (placed; the shopper can still cancel) -> release by the order process (after the
post-capture cancel window, the order process's own timer; imported orders at once) -> `submitted` (the provider has it) ->
`shipped` (the provider says so: stock leaves the shelf and the reservations go, in one transaction) -> `delivered`.
`failed` waits for staff to reroute it (the old one becomes `canceled`, a new one `requested`). The order's
`fulfillment_status` -- a formula, not a state -- is `fulfilled` when nothing is left to ship (row fact `order.fulfilled`). Every change is a row write -- the processes'
scripts, staff's Fulfillments buttons, later a 3PL's adapter -- held to the state machine; the same status again
changes nothing; anything else is RR409.

The order process (BPMN `order-process`, subject the `commerce.order` row) decides *when* to release; each fulfillment then
runs its own `fulfillment-process` (subject the `commerce.fulfillment` row, started by the row fact `fulfillment.released`): submit, wait for the
provider's facts, mail the shopper, ask staff when it fails. Plan: backlog/docs/plans/2026-10-24-oms-o2-fulfillment-plan.zh.md
