# 60-calc — pure commerce calculations

Every function here is IMMUTABLE and reads NO table: values in, values out. Inputs and outputs are
jsonb shaped like the API DTOs (camelCase), so the same function serves the catalog read, the cart
recompute and (later) the order snapshot — each pricing rule exists exactly once.

One function per file, grouped by module (`money/`, `price/`, `totals/`, `tax/`, `promotion/`).
Money is `numeric` end to end. The amounts of a cart or an order are formulas (`managed/formulas/`,
rounding policy D4 in `cart_line_item.json`); `totals/` only shows them. Invalid input raises SQLSTATE 22023.

Hand-computed samples: `pnpm tsx --env-file=.env commerce/smokes/samples/run.ts`.
