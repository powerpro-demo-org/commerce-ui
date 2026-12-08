--
-- commerce: payment -- payment_provider, payment_collection, payment_session.
--
-- A cart gets one payment collection; the shopper's chosen provider opens a session on it for the
-- cart's total at that moment. Completing the cart needs an authorized session whose amount still
-- equals the (recomputed) total. Captures, refunds and the order ledger come in the next phase.
--

-- Which providers checkout offers. The base schema seeds none: the sample data adds the no-charge
-- test provider (code 'system'), so a real org never offers it by accident. code = which implementation: commerce's
-- actions dispatch on it ('stripe': the stripe connector, managed/meta-actions), SQL settles 'system' itself.
CREATE TABLE IF NOT EXISTS "commerce"."payment_provider" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "is_enabled" boolean DEFAULT true NOT NULL,
    "rank" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "payment_provider_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_provider_code_key" UNIQUE ("code"),
    CONSTRAINT "payment_provider_code_format" CHECK ("code" ~ '^[a-z0-9_]+$')
);

DO $$ BEGIN
  CREATE TYPE "commerce"."payment_session_status" AS ENUM ('pending', 'requires_more', 'authorized', 'error', 'canceled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "commerce"."payment_collection" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "cart_id" "uuid" NOT NULL,
    "order_id" "uuid",
    "currency_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "payment_collection_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_collection_cart_id_key" UNIQUE ("cart_id"),
    CONSTRAINT "payment_collection_order_id_key" UNIQUE ("order_id"),
    CONSTRAINT "payment_collection_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "commerce"."cart" ("id") ON DELETE CASCADE,
    CONSTRAINT "payment_collection_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce"."order" ("id"),
    CONSTRAINT "payment_collection_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id")
);

DROP TRIGGER IF EXISTS "payment_collection_set_updated_at" ON "commerce"."payment_collection";
CREATE TRIGGER "payment_collection_set_updated_at" BEFORE UPDATE ON "commerce"."payment_collection"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- At most one live (not canceled) session per collection: choosing again cancels the previous one.
CREATE TABLE IF NOT EXISTS "commerce"."payment_session" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "collection_id" "uuid" NOT NULL,
    "provider_id" "uuid" NOT NULL,
    "status" "commerce"."payment_session_status" DEFAULT 'pending' NOT NULL,
    "amount" numeric NOT NULL,
    "currency_id" "uuid" NOT NULL,
    "data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "authorized_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "payment_session_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_session_amount_non_negative" CHECK ("amount" >= 0),
    CONSTRAINT "payment_session_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "commerce"."payment_collection" ("id") ON DELETE CASCADE,
    CONSTRAINT "payment_session_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "commerce"."payment_provider" ("id"),
    CONSTRAINT "payment_session_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id")
);

COMMENT ON COLUMN "commerce"."payment_session"."amount" IS 'The cart total (rounded to the currency) when the session was opened. Completion requires it to still equal the total.';
COMMENT ON COLUMN "commerce"."payment_session"."data" IS 'Provider state (e.g. the Stripe PaymentIntent id). Never card data.';

CREATE UNIQUE INDEX IF NOT EXISTS "payment_session_one_live_per_collection" ON "commerce"."payment_session" ("collection_id") WHERE "status" <> 'canceled';

DROP TRIGGER IF EXISTS "payment_session_set_updated_at" ON "commerce"."payment_session";
CREATE TRIGGER "payment_session_set_updated_at" BEFORE UPDATE ON "commerce"."payment_session"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();
