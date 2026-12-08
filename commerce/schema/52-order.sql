--
-- commerce: orders -- order, order_line_item (+adjustment, +tax_line), order_shipping_method (+adjustment, +tax_line).
--
-- An order is a read-only snapshot of the cart at completion (no order editing in v1): display fields
-- are copied, not joined, so later catalog edits don't rewrite history. Amounts are stored, not recomputed: whoever
-- captures the order (checkout from the cart's computed totals, a marketplace import from what it charged) writes
-- each line's subtotal and discount and each tax line's amount; everything else is a formula
-- (managed/formulas/: a line's tax and total, the order's totals summed from its lines in the same transaction).
-- "order" is a reserved word: always quote it.
--

DO $$ BEGIN
  CREATE TYPE "commerce"."order_status" AS ENUM ('draft', 'pending', 'canceled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- draft (A2d of backlog/docs/plans/2026-11-01-a2-platform-rules-plan.zh.md): an order is written as a draft -- the order, then
-- its lines -- and placed by draft -> pending, which its state machine checks and which locks its lines (line_of).

CREATE TABLE IF NOT EXISTS "commerce"."order" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "display_id" integer GENERATED ALWAYS AS IDENTITY,
    "cart_id" "uuid",
    "status" "commerce"."order_status" DEFAULT 'draft' NOT NULL,
    "region_id" "uuid" NOT NULL,
    "currency_id" "uuid" NOT NULL,
    "locale" "text",
    "email" "text",
    "shipping_address" "jsonb",
    "billing_address" "jsonb",
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "canceled_at" timestamp with time zone,
    -- The signed-in customer who placed it (from cart.customer_id). Guest orders have none; a customer
    -- still sees them in their account by email (see 90-customer).
    "customer_id" "uuid" REFERENCES "commerce"."customer" ("id") ON DELETE SET NULL,
    -- The shopper asked to cancel (commerce.customer_order_cancel_request): a fact for the order process, which decides.
    -- canceled_at is when it was actually canceled (commerce.order_cancel).
    "cancel_requested_at" timestamp with time zone,
    -- Why it was canceled, as the canceling call said (commerce.order_cancel's reason: the order process passes
    -- customer_request / staff_request / authorization_expiring); the shopper's cancellation email words it.
    "cancel_reason" "text",
    -- Sales channels (51-sales-channel.sql). An order is either the storefront's own -- placed from a cart, its amounts
    -- copied from the cart's -- or imported from a marketplace (commerce.channel_order_import): no cart, its amounts as the
    -- marketplace charged them, possibly no buyer email or address (marketplaces hide them). Which one = its cart_id or
    -- external_id (order_source). What its channel does (who collects, who manages) is the channel's policy, read through the FK.
    "sales_channel_id" "uuid" NOT NULL,
    "external_id" "text",
    "placed_at" timestamp with time zone DEFAULT now() NOT NULL,
    "attribution" "jsonb",
    "fulfilled_by_channel" boolean DEFAULT false NOT NULL,
    -- Its sales channel's policies (D4), read through the relation by formulas (managed/formulas/order.json): the
    -- Order Process branches on the order row it starts with. Never written by anything else.
    "payment_collected_by" "commerce"."sales_channel_party",
    "order_managed_by" "commerce"."sales_channel_party",
    -- The order's totals: sums over its lines, kept in sync in the writing transaction (formulas, mode sync) -- items_*
    -- over order_line_item, shipping_* over order_shipping_method, the plain ones over both. All sums of lines (none reads
    -- another of the order's own totals), so the order table never needs a generated column and views may read them.
    "items_subtotal" numeric NOT NULL DEFAULT 0,
    "items_discount_subtotal" numeric NOT NULL DEFAULT 0,
    "items_discount_tax_total" numeric NOT NULL DEFAULT 0,
    "items_discount_total" numeric NOT NULL DEFAULT 0,
    "items_tax_total" numeric NOT NULL DEFAULT 0,
    "items_original_tax_total" numeric NOT NULL DEFAULT 0,
    "items_total" numeric NOT NULL DEFAULT 0,
    "items_original_total" numeric NOT NULL DEFAULT 0,
    "shipping_subtotal" numeric NOT NULL DEFAULT 0,
    "shipping_discount_subtotal" numeric NOT NULL DEFAULT 0,
    "shipping_discount_tax_total" numeric NOT NULL DEFAULT 0,
    "shipping_discount_total" numeric NOT NULL DEFAULT 0,
    "shipping_tax_total" numeric NOT NULL DEFAULT 0,
    "shipping_original_tax_total" numeric NOT NULL DEFAULT 0,
    "shipping_total" numeric NOT NULL DEFAULT 0,
    "shipping_original_total" numeric NOT NULL DEFAULT 0,
    "subtotal" numeric NOT NULL DEFAULT 0,
    "discount_subtotal" numeric NOT NULL DEFAULT 0,
    "discount_tax_total" numeric NOT NULL DEFAULT 0,
    "discount_total" numeric NOT NULL DEFAULT 0,
    "tax_total" numeric NOT NULL DEFAULT 0,
    "original_tax_total" numeric NOT NULL DEFAULT 0,
    "total" numeric NOT NULL DEFAULT 0,
    "original_total" numeric NOT NULL DEFAULT 0,
    CONSTRAINT "order_pkey" PRIMARY KEY ("id"),
    -- One order per cart: completing a cart twice returns the same order.
    CONSTRAINT "order_cart_id_key" UNIQUE ("cart_id"),
    CONSTRAINT "order_display_id_key" UNIQUE ("display_id"),
    CONSTRAINT "order_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "commerce"."cart" ("id"),
    CONSTRAINT "order_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "commerce"."region" ("id"),
    CONSTRAINT "order_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id")
);

CREATE INDEX IF NOT EXISTS "order_customer_id_idx" ON "commerce"."order" ("customer_id") WHERE "customer_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "order_email_lower_idx" ON "commerce"."order" (lower("email"));

COMMENT ON COLUMN "commerce"."order"."shipping_address" IS 'Snapshot, same snake_case shape as cart.shipping_address.';

DO $$ BEGIN
  ALTER TABLE "commerce"."order" ADD CONSTRAINT "order_sales_channel_id_fkey" FOREIGN KEY ("sales_channel_id") REFERENCES "commerce"."sales_channel" ("id");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "commerce"."order" ADD CONSTRAINT "order_source" CHECK (("cart_id" IS NULL) <> ("external_id" IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "commerce"."order" ADD CONSTRAINT "order_from_cart_complete" CHECK ("cart_id" IS NULL OR ("email" IS NOT NULL AND "shipping_address" IS NOT NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "commerce"."order" ADD CONSTRAINT "order_attribution_is_object" CHECK ("attribution" IS NULL OR jsonb_typeof("attribution") = 'object');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "commerce"."order" ADD CONSTRAINT "order_sales_channel_external_id_key" UNIQUE ("sales_channel_id", "external_id");
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;
CREATE INDEX IF NOT EXISTS "order_sales_channel_created_at_idx" ON "commerce"."order" ("sales_channel_id", "created_at");

-- The latest it may ship without being late on its channel (TASK-83: Fulfillment desk, Channel health). The channel's own
-- date when it sends one (channel_order_import's shipBy); else order_ship_by from the channel's handling days and cut-off,
-- set when the order is inserted (order_ship_by_on_insert). A promise made at placing: stored, never recomputed.
ALTER TABLE "commerce"."order" ADD COLUMN IF NOT EXISTS "ship_by" timestamp with time zone;

COMMENT ON COLUMN "commerce"."order"."external_id" IS 'The marketplace''s order id (imported orders only).';
COMMENT ON COLUMN "commerce"."order"."fulfilled_by_channel" IS 'Imported orders the marketplace ships itself (Amazon FBA): no stock is reserved and commerce never fulfills them.';
COMMENT ON COLUMN "commerce"."order"."placed_at" IS 'When the buyer placed it: at checkout on the storefront, on the marketplace for an imported order (when it says, else when it was imported).';
COMMENT ON COLUMN "commerce"."order"."attribution" IS 'Storefront orders: where the shopper came from (last non-direct visit within 30 days), copied from the cart. {source, medium?, campaign?, content?, term?, referrer?, landingPath?, touchedAt}.';

DROP TRIGGER IF EXISTS "order_set_updated_at" ON "commerce"."order";
CREATE TRIGGER "order_set_updated_at" BEFORE UPDATE ON "commerce"."order"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE TABLE IF NOT EXISTS "commerce"."order_line_item" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "variant_id" "uuid",
    "product_id" "uuid",
    "product_title" "text" NOT NULL,
    "product_handle" "text",
    "variant_title" "text" NOT NULL,
    "sku" "text",
    "options" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "thumbnail" "text",
    "quantity" integer NOT NULL,
    "unit_price" numeric NOT NULL,
    "is_tax_inclusive" boolean NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    -- Imported orders: the marketplace's id for the line (Amazon OrderItemId, ...), which shipment confirmations name.
    "external_id" "text",
    -- Amounts (OMS core D1, backlog/docs/plans/2026-11-01-a3a-formula-plan.zh.md §5): the capture writes subtotal and
    -- discount_subtotal (net of tax, rounded to the currency) and each tax line's amount / original_amount (before
    -- discounts); the rest are the formulas in managed/formulas/ -- tax_total / original_tax_total = the tax lines' sums,
    -- discount_tax_total, discount_total, total, original_total = the AmountBreakdown identities (generated columns).
    "subtotal" numeric NOT NULL,
    "discount_subtotal" numeric NOT NULL,
    "tax_total" numeric NOT NULL DEFAULT 0,
    "original_tax_total" numeric NOT NULL DEFAULT 0,
    "discount_tax_total" numeric,
    "discount_total" numeric,
    "total" numeric,
    "original_total" numeric,
    CONSTRAINT "order_line_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_line_item_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "order_line_item_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce"."order" ("id") ON DELETE CASCADE,
    CONSTRAINT "order_line_item_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "commerce"."product_variant" ("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "order_line_item_order_id_idx" ON "commerce"."order_line_item" ("order_id");
CREATE INDEX IF NOT EXISTS "order_line_item_variant_id_idx" ON "commerce"."order_line_item" ("variant_id");

CREATE TABLE IF NOT EXISTS "commerce"."order_line_item_adjustment" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "item_id" "uuid" NOT NULL,
    "promotion_id" "uuid",
    "code" "text" NOT NULL,
    "amount" numeric NOT NULL,
    "is_tax_inclusive" boolean NOT NULL,
    CONSTRAINT "order_line_item_adjustment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_line_item_adjustment_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "commerce"."order_line_item" ("id") ON DELETE CASCADE,
    CONSTRAINT "order_line_item_adjustment_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "commerce"."promotion" ("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "order_line_item_adjustment_item_id_idx" ON "commerce"."order_line_item_adjustment" ("item_id");

CREATE TABLE IF NOT EXISTS "commerce"."order_line_item_tax_line" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "item_id" "uuid" NOT NULL,
    "tax_rate_id" "uuid",
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "rate" numeric,
    -- Tax lines carry the amount charged (a marketplace rarely says the rate; a storefront line's rate is a record of how
    -- checkout computed it).
    "amount" numeric NOT NULL,
    -- A tax line's amount after discounts and before them (the line's tax and its tax without discounts). The rate, when
    -- the marketplace says it, is only a record.
    "original_amount" numeric NOT NULL,
    CONSTRAINT "order_line_item_tax_line_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_line_item_tax_line_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "commerce"."order_line_item" ("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "order_line_item_tax_line_item_id_idx" ON "commerce"."order_line_item_tax_line" ("item_id");

CREATE TABLE IF NOT EXISTS "commerce"."order_shipping_method" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "shipping_option_id" "uuid",
    "name" "text" NOT NULL,
    "amount" numeric NOT NULL,
    "is_tax_inclusive" boolean NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "subtotal" numeric NOT NULL,
    "discount_subtotal" numeric NOT NULL,
    "tax_total" numeric NOT NULL DEFAULT 0,
    "original_tax_total" numeric NOT NULL DEFAULT 0,
    "discount_tax_total" numeric,
    "discount_total" numeric,
    "total" numeric,
    "original_total" numeric,
    CONSTRAINT "order_shipping_method_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_shipping_method_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce"."order" ("id") ON DELETE CASCADE,
    CONSTRAINT "order_shipping_method_shipping_option_id_fkey" FOREIGN KEY ("shipping_option_id") REFERENCES "commerce"."shipping_option" ("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "order_shipping_method_order_id_idx" ON "commerce"."order_shipping_method" ("order_id");

CREATE TABLE IF NOT EXISTS "commerce"."order_shipping_method_adjustment" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "shipping_method_id" "uuid" NOT NULL,
    "promotion_id" "uuid",
    "code" "text" NOT NULL,
    "amount" numeric NOT NULL,
    "is_tax_inclusive" boolean NOT NULL,
    CONSTRAINT "order_shipping_method_adjustment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_shipping_method_adjustment_shipping_method_id_fkey" FOREIGN KEY ("shipping_method_id") REFERENCES "commerce"."order_shipping_method" ("id") ON DELETE CASCADE,
    CONSTRAINT "order_shipping_method_adjustment_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "commerce"."promotion" ("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "order_shipping_method_adjustment_method_id_idx" ON "commerce"."order_shipping_method_adjustment" ("shipping_method_id");

CREATE TABLE IF NOT EXISTS "commerce"."order_shipping_method_tax_line" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "shipping_method_id" "uuid" NOT NULL,
    "tax_rate_id" "uuid",
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "rate" numeric,
    "amount" numeric NOT NULL,
    "original_amount" numeric NOT NULL,
    CONSTRAINT "order_shipping_method_tax_line_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_shipping_method_tax_line_shipping_method_id_fkey" FOREIGN KEY ("shipping_method_id") REFERENCES "commerce"."order_shipping_method" ("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "order_shipping_method_tax_line_method_id_idx" ON "commerce"."order_shipping_method_tax_line" ("shipping_method_id");

-- order's input rules: CHECKs, whose comment is what a violation tells the writer (23514 -> 400, meta_constraint.description).
-- Rules only check: trimming and the like are the writer's (backlog/docs/plans/2026-11-01-a2-platform-rules-plan.zh.md Q11).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_cancel_reason_length' AND conrelid = '"commerce"."order"'::regclass) THEN
    ALTER TABLE "commerce"."order" ADD CONSTRAINT "order_cancel_reason_length" CHECK (char_length("cancel_reason") <= 200);
  END IF;
END $$;
COMMENT ON CONSTRAINT "order_cancel_reason_length" ON "commerce"."order" IS 'cancel_reason is too long (at most 200 characters)';
