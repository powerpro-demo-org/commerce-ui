--
-- commerce: cart -- cart, cart_promotion, cart_line_item (+ adjustment, tax_line),
-- cart_shipping_method (+ adjustment, tax_line).
--
-- A cart stores its PRICED STATE: each line's unit price, its tax lines and its
-- adjustments, all rewritten together by every cart mutation (one transaction,
-- SELECT ... FOR UPDATE on the cart row; see design doc §7.1). Totals are never
-- stored -- commerce/lib `computeCartTotals` derives them on read.
--
-- Display fields (product title, thumbnail, variant options) are NOT copied onto
-- lines: the cart API joins the catalog on read. Snapshots belong to the order,
-- written at placement.
--

CREATE TABLE IF NOT EXISTS "commerce"."cart" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "realm_session_id" "uuid",
    "region_id" "uuid" NOT NULL,
    "currency_id" "uuid" NOT NULL,
    "locale" "text",
    "customer_id" "uuid",
    "email" "text",
    "shipping_address" "jsonb",
    "billing_address" "jsonb",
    "completed_at" timestamp with time zone,
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    -- Where the shopper came from (the storefront's last non-direct visit within 30 days), set by cart_update and
    -- copied to the order. Shape: commerce.cart_attribution_from_api.
    "attribution" "jsonb",
    -- A3d F6 (backlog/docs/plans/2026-11-04-sync-forward-read-plan.zh.md §3): a cart's amounts are formulas (managed/formulas/), computed
    -- in the write that changes them; only the platform writes these columns.
    "digits" integer,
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
    CONSTRAINT "cart_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cart_shipping_address_is_object" CHECK ("shipping_address" IS NULL OR jsonb_typeof("shipping_address") = 'object'),
    CONSTRAINT "cart_billing_address_is_object" CHECK ("billing_address" IS NULL OR jsonb_typeof("billing_address") = 'object'),
    CONSTRAINT "cart_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "commerce"."region" ("id"),
    CONSTRAINT "cart_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id")
);

COMMENT ON COLUMN "commerce"."cart"."realm_session_id" IS 'The storefront session it is the cart of (public.realm_session, A5.5): the cart functions find it by public.realm_session_id(). A session has one open cart; signing in upgrades the session in place, so the cart stays. Null for a cart made otherwise (a smoke''s, a staff test order).';
COMMENT ON COLUMN "commerce"."cart"."currency_id" IS 'Copied from the region when the cart is created or its region changes; carts never mix currencies.';
COMMENT ON COLUMN "commerce"."cart"."locale" IS 'BCP 47 language of the storefront session (from the /{lang}-{country} prefix), for emails and order display.';
COMMENT ON COLUMN "commerce"."cart"."customer_id" IS 'The signed-in account of its session (public.realm_account_id()), stamped by cart_lock_open; orders inherit it.';
COMMENT ON COLUMN "commerce"."cart"."shipping_address" IS 'Address object; country_code / province_code (lowercase) drive tax resolution.';

DO $$ BEGIN
  ALTER TABLE "commerce"."cart" ADD CONSTRAINT "cart_attribution_is_object" CHECK ("attribution" IS NULL OR jsonb_typeof("attribution") = 'object');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- The column predates the customer table (48-customer), so its FK is added here rather than inline.
DO $$ BEGIN
  ALTER TABLE "commerce"."cart" ADD CONSTRAINT "cart_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "commerce"."customer" ("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "commerce"."cart" ADD CONSTRAINT "cart_realm_session_id_fkey" FOREIGN KEY ("realm_session_id") REFERENCES "public"."realm_session" ("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "cart_realm_session_open_key" ON "commerce"."cart" ("realm_session_id") WHERE "completed_at" IS NULL AND "deleted_at" IS NULL;
CREATE INDEX IF NOT EXISTS "cart_customer_id_idx" ON "commerce"."cart" ("customer_id") WHERE "customer_id" IS NOT NULL AND "completed_at" IS NULL AND "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "cart_set_updated_at" ON "commerce"."cart";
CREATE TRIGGER "cart_set_updated_at" BEFORE UPDATE ON "commerce"."cart"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- Codes the shopper entered. Automatic promotions are not listed here: they are
-- candidates on every recompute. Kept separately from adjustments so a code that
-- currently discounts nothing (threshold not met yet) stays on the cart.
CREATE TABLE IF NOT EXISTS "commerce"."cart_promotion" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "cart_id" "uuid" NOT NULL,
    "promotion_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "cart_promotion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cart_promotion_key" UNIQUE ("cart_id", "promotion_id"),
    CONSTRAINT "cart_promotion_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "commerce"."cart" ("id") ON DELETE CASCADE,
    CONSTRAINT "cart_promotion_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "commerce"."promotion" ("id")
);

CREATE INDEX IF NOT EXISTS "cart_promotion_promotion_id_idx" ON "commerce"."cart_promotion" ("promotion_id");

-- Lines are hard-deleted when removed: a cart is a draft, history lives on the order.
CREATE TABLE IF NOT EXISTS "commerce"."cart_line_item" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "cart_id" "uuid" NOT NULL,
    "variant_id" "uuid" NOT NULL,
    "quantity" integer NOT NULL,
    "unit_price" numeric NOT NULL,
    "is_tax_inclusive" boolean NOT NULL,
    "is_discountable" boolean DEFAULT true NOT NULL,
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "digits" integer,
    "raw_subtotal" numeric NOT NULL DEFAULT 0,
    "raw_original_total" numeric NOT NULL DEFAULT 0,
    "raw_discount" numeric NOT NULL DEFAULT 0,
    "tax_rate_sum" numeric NOT NULL DEFAULT 0,
    "tax_total" numeric NOT NULL DEFAULT 0,
    "original_tax_total" numeric NOT NULL DEFAULT 0,
    "subtotal" numeric NOT NULL DEFAULT 0,
    "discount_subtotal" numeric NOT NULL DEFAULT 0,
    "discount_tax_total" numeric NOT NULL DEFAULT 0,
    "discount_total" numeric NOT NULL DEFAULT 0,
    "total" numeric NOT NULL DEFAULT 0,
    "original_total" numeric NOT NULL DEFAULT 0,
    CONSTRAINT "cart_line_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cart_line_item_quantity_positive" CHECK ("quantity" >= 1),
    CONSTRAINT "cart_line_item_unit_price_non_negative" CHECK ("unit_price" >= 0),
    CONSTRAINT "cart_line_item_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "commerce"."cart" ("id") ON DELETE CASCADE,
    CONSTRAINT "cart_line_item_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "commerce"."product_variant" ("id")
);

COMMENT ON COLUMN "commerce"."cart_line_item"."unit_price" IS 'Selected by selectPrice at the last cart mutation (quantity tiers included). Refreshed on every mutation, not on read.';

-- One line per variant: adding a variant already in the cart raises that line's quantity
-- (INSERT ... ON CONFLICT (cart_id, variant_id) DO UPDATE in cart_add_line_item).
CREATE UNIQUE INDEX IF NOT EXISTS "cart_line_item_cart_variant_key" ON "commerce"."cart_line_item" ("cart_id", "variant_id");
CREATE INDEX IF NOT EXISTS "cart_line_item_variant_id_idx" ON "commerce"."cart_line_item" ("variant_id");

DROP TRIGGER IF EXISTS "cart_line_item_set_updated_at" ON "commerce"."cart_line_item";
CREATE TRIGGER "cart_line_item_set_updated_at" BEFORE UPDATE ON "commerce"."cart_line_item"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- Adjustments and tax lines are replaced wholesale on every recompute: insert-only rows.
CREATE TABLE IF NOT EXISTS "commerce"."cart_line_item_adjustment" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "item_id" "uuid" NOT NULL,
    "promotion_id" "uuid",
    "code" "text" NOT NULL,
    "amount" numeric NOT NULL,
    "is_tax_inclusive" boolean NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "cart_line_item_adjustment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cart_line_item_adjustment_amount_non_negative" CHECK ("amount" >= 0),
    CONSTRAINT "cart_line_item_adjustment_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "commerce"."cart_line_item" ("id") ON DELETE CASCADE,
    CONSTRAINT "cart_line_item_adjustment_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "commerce"."promotion" ("id")
);

COMMENT ON COLUMN "commerce"."cart_line_item_adjustment"."amount" IS 'Discount on the whole line (not per unit), unrounded. Tax-inclusive iff is_tax_inclusive.';

CREATE INDEX IF NOT EXISTS "cart_line_item_adjustment_item_id_idx" ON "commerce"."cart_line_item_adjustment" ("item_id");
CREATE INDEX IF NOT EXISTS "cart_line_item_adjustment_promotion_id_idx" ON "commerce"."cart_line_item_adjustment" ("promotion_id");

CREATE TABLE IF NOT EXISTS "commerce"."cart_line_item_tax_line" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "item_id" "uuid" NOT NULL,
    "tax_rate_id" "uuid",
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "rate" numeric NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "amount" numeric NOT NULL DEFAULT 0,
    "original_amount" numeric NOT NULL DEFAULT 0,
    CONSTRAINT "cart_line_item_tax_line_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cart_line_item_tax_line_rate_range" CHECK ("rate" >= 0 AND "rate" <= 100),
    CONSTRAINT "cart_line_item_tax_line_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "commerce"."cart_line_item" ("id") ON DELETE CASCADE,
    CONSTRAINT "cart_line_item_tax_line_tax_rate_id_fkey" FOREIGN KEY ("tax_rate_id") REFERENCES "commerce"."tax_rate" ("id")
);

CREATE INDEX IF NOT EXISTS "cart_line_item_tax_line_item_id_idx" ON "commerce"."cart_line_item_tax_line" ("item_id");

-- One shipping method per cart in v1 (the API replaces it); the table allows more for split shipments later.
CREATE TABLE IF NOT EXISTS "commerce"."cart_shipping_method" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "cart_id" "uuid" NOT NULL,
    "shipping_option_id" "uuid" NOT NULL,
    "amount" numeric NOT NULL,
    "is_tax_inclusive" boolean NOT NULL,
    "data" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "digits" integer,
    "raw_subtotal" numeric NOT NULL DEFAULT 0,
    "raw_original_total" numeric NOT NULL DEFAULT 0,
    "raw_discount" numeric NOT NULL DEFAULT 0,
    "tax_rate_sum" numeric NOT NULL DEFAULT 0,
    "tax_total" numeric NOT NULL DEFAULT 0,
    "original_tax_total" numeric NOT NULL DEFAULT 0,
    "subtotal" numeric NOT NULL DEFAULT 0,
    "discount_subtotal" numeric NOT NULL DEFAULT 0,
    "discount_tax_total" numeric NOT NULL DEFAULT 0,
    "discount_total" numeric NOT NULL DEFAULT 0,
    "total" numeric NOT NULL DEFAULT 0,
    "original_total" numeric NOT NULL DEFAULT 0,
    CONSTRAINT "cart_shipping_method_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cart_shipping_method_amount_non_negative" CHECK ("amount" >= 0),
    CONSTRAINT "cart_shipping_method_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "commerce"."cart" ("id") ON DELETE CASCADE,
    CONSTRAINT "cart_shipping_method_shipping_option_id_fkey" FOREIGN KEY ("shipping_option_id") REFERENCES "commerce"."shipping_option" ("id")
);

CREATE INDEX IF NOT EXISTS "cart_shipping_method_cart_id_idx" ON "commerce"."cart_shipping_method" ("cart_id");
CREATE INDEX IF NOT EXISTS "cart_shipping_method_shipping_option_id_idx" ON "commerce"."cart_shipping_method" ("shipping_option_id");

DROP TRIGGER IF EXISTS "cart_shipping_method_set_updated_at" ON "commerce"."cart_shipping_method";
CREATE TRIGGER "cart_shipping_method_set_updated_at" BEFORE UPDATE ON "commerce"."cart_shipping_method"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE TABLE IF NOT EXISTS "commerce"."cart_shipping_method_adjustment" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "shipping_method_id" "uuid" NOT NULL,
    "promotion_id" "uuid",
    "code" "text" NOT NULL,
    "amount" numeric NOT NULL,
    "is_tax_inclusive" boolean NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "cart_shipping_method_adjustment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cart_shipping_method_adjustment_amount_non_negative" CHECK ("amount" >= 0),
    CONSTRAINT "cart_shipping_method_adjustment_shipping_method_id_fkey" FOREIGN KEY ("shipping_method_id") REFERENCES "commerce"."cart_shipping_method" ("id") ON DELETE CASCADE,
    CONSTRAINT "cart_shipping_method_adjustment_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "commerce"."promotion" ("id")
);

CREATE INDEX IF NOT EXISTS "cart_shipping_method_adjustment_shipping_method_id_idx" ON "commerce"."cart_shipping_method_adjustment" ("shipping_method_id");
CREATE INDEX IF NOT EXISTS "cart_shipping_method_adjustment_promotion_id_idx" ON "commerce"."cart_shipping_method_adjustment" ("promotion_id");

CREATE TABLE IF NOT EXISTS "commerce"."cart_shipping_method_tax_line" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "shipping_method_id" "uuid" NOT NULL,
    "tax_rate_id" "uuid",
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "rate" numeric NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "amount" numeric NOT NULL DEFAULT 0,
    "original_amount" numeric NOT NULL DEFAULT 0,
    CONSTRAINT "cart_shipping_method_tax_line_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cart_shipping_method_tax_line_rate_range" CHECK ("rate" >= 0 AND "rate" <= 100),
    CONSTRAINT "cart_shipping_method_tax_line_shipping_method_id_fkey" FOREIGN KEY ("shipping_method_id") REFERENCES "commerce"."cart_shipping_method" ("id") ON DELETE CASCADE,
    CONSTRAINT "cart_shipping_method_tax_line_tax_rate_id_fkey" FOREIGN KEY ("tax_rate_id") REFERENCES "commerce"."tax_rate" ("id")
);

CREATE INDEX IF NOT EXISTS "cart_shipping_method_tax_line_shipping_method_id_idx" ON "commerce"."cart_shipping_method_tax_line" ("shipping_method_id");

