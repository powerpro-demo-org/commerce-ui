// A storefront checkout (one tee, the no-charge test provider): the order row is the fact order.placed.
return await context.api.actions.call("test_order", { items: [{ sku: "TEE-M" }] });
