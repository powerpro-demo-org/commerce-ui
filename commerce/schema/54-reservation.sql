--
-- commerce: reservation -- stock an order line holds at a location.
--
-- The only record of what is held: available = stocked_quantity - sum(reservation.quantity)
-- (v_inventory_level), per inventory level (item × location). Written only by order completion (order_reserve_inventory) under row locks
-- on the inventory levels it draws from; released when its fulfillment is canceled, or taken off the shelf when it ships
-- (89-fulfillment/on: stocked_quantity goes down by the same amount). Each row belongs to a fulfillment_item
-- (58-fulfillment.sql adds the column once that table exists) and is held where it ships (reservation_guard).
--
CREATE TABLE IF NOT EXISTS "commerce"."reservation" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "inventory_level_id" "uuid" NOT NULL,
    "order_line_item_id" "uuid" NOT NULL,
    "quantity" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "reservation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reservation_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "reservation_inventory_level_id_fkey" FOREIGN KEY ("inventory_level_id") REFERENCES "commerce"."inventory_level" ("id"),
    CONSTRAINT "reservation_order_line_item_id_fkey" FOREIGN KEY ("order_line_item_id") REFERENCES "commerce"."order_line_item" ("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "reservation_inventory_level_id_idx" ON "commerce"."reservation" ("inventory_level_id");
CREATE INDEX IF NOT EXISTS "reservation_order_line_item_id_idx" ON "commerce"."reservation" ("order_line_item_id");
