--
-- commerce: customers -- customer, customer_address.
--
-- Shoppers' own accounts (design doc D3: never Supabase Auth, which is the team's): the account table of the realm
-- storefront (managed/realms/storefront.json, A5.5). The platform signs them in -- a code mailed to the address, the
-- first sign-in adds the row -- and keeps their sessions (public.realm_session); public.realm_account_id() is the
-- signed-in one. Their own rows are theirs by RLS: the door's forms write as form_writer with the session's claims.
--

CREATE TABLE IF NOT EXISTS "commerce"."customer" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "email" "text" NOT NULL,
    "first_name" "text",
    "last_name" "text",
    "phone" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "customer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customer_email_key" UNIQUE ("email"),
    CONSTRAINT "customer_email_lowercase" CHECK ("email" = lower("email"))
);

COMMENT ON COLUMN "commerce"."customer"."email" IS 'Lowercase. Proven by a login code, so the account also sees guest orders placed with it.';

-- The profile is written on the public door (the Profile form): its lengths are the table's.
DO $$ BEGIN
  ALTER TABLE "commerce"."customer" ADD CONSTRAINT "customer_profile_lengths"
    CHECK (char_length("first_name") <= 100 AND char_length("last_name") <= 100 AND char_length("phone") <= 40);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DROP TRIGGER IF EXISTS "customer_set_updated_at" ON "commerce"."customer";
CREATE TRIGGER "customer_set_updated_at" BEFORE UPDATE ON "commerce"."customer"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- The address book. Addresses are stored like cart.shipping_address (snake_case jsonb), so choosing one
-- at checkout is a plain copy. At most one default per customer.
CREATE TABLE IF NOT EXISTS "commerce"."customer_address" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "customer_id" "uuid" NOT NULL,
    "address" "jsonb" NOT NULL,
    "is_default" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "customer_address_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customer_address_is_object" CHECK (jsonb_typeof("address") = 'object'),
    CONSTRAINT "customer_address_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "commerce"."customer" ("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "customer_address_customer_id_idx" ON "commerce"."customer_address" ("customer_id");
CREATE UNIQUE INDEX IF NOT EXISTS "customer_address_one_default" ON "commerce"."customer_address" ("customer_id") WHERE "is_default";

DROP TRIGGER IF EXISTS "customer_address_set_updated_at" ON "commerce"."customer_address";
CREATE TRIGGER "customer_address_set_updated_at" BEFORE UPDATE ON "commerce"."customer_address"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- Whose rows (A5.5): a customer's profile and address book are written on the public door by forms (managed/forms/
-- profile, address) as form_writer with the session's claims. Staff forms (no realm session) and the engine keep the
-- whole table; a session only its own account's rows. A new address is the signed-in account's. The address rules
-- (complete, one default) are 90-customer/guard, for every writer.
ALTER TABLE "commerce"."customer_address" ALTER COLUMN "customer_id" SET DEFAULT "public"."realm_account_id"();

ALTER TABLE "commerce"."customer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "commerce"."customer_address" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff" ON "commerce"."customer";
CREATE POLICY "staff" ON "commerce"."customer" FOR ALL TO "form_writer"
    USING ("public"."realm_session_id"() IS NULL) WITH CHECK ("public"."realm_session_id"() IS NULL);
-- A session reads and edits its own account's row (an UPDATE reads the row first); it never adds or removes one.
DROP POLICY IF EXISTS "own" ON "commerce"."customer";
CREATE POLICY "own" ON "commerce"."customer" FOR UPDATE TO "form_writer"
    USING ("id" = "public"."realm_account_id"()) WITH CHECK ("id" = "public"."realm_account_id"());
DROP POLICY IF EXISTS "own_read" ON "commerce"."customer";
CREATE POLICY "own_read" ON "commerce"."customer" FOR SELECT TO "form_writer" USING ("id" = "public"."realm_account_id"());
DROP POLICY IF EXISTS "engine" ON "commerce"."customer";
CREATE POLICY "engine" ON "commerce"."customer" FOR ALL TO "workos_engine" USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "readers" ON "commerce"."customer";
CREATE POLICY "readers" ON "commerce"."customer" FOR SELECT TO "graphql_reader" USING (true);

DROP POLICY IF EXISTS "staff" ON "commerce"."customer_address";
CREATE POLICY "staff" ON "commerce"."customer_address" FOR ALL TO "form_writer"
    USING ("public"."realm_session_id"() IS NULL) WITH CHECK ("public"."realm_session_id"() IS NULL);
DROP POLICY IF EXISTS "own" ON "commerce"."customer_address";
CREATE POLICY "own" ON "commerce"."customer_address" FOR ALL TO "form_writer"
    USING ("customer_id" = "public"."realm_account_id"()) WITH CHECK ("customer_id" = "public"."realm_account_id"());
DROP POLICY IF EXISTS "engine" ON "commerce"."customer_address";
CREATE POLICY "engine" ON "commerce"."customer_address" FOR ALL TO "workos_engine" USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "readers" ON "commerce"."customer_address";
CREATE POLICY "readers" ON "commerce"."customer_address" FOR SELECT TO "graphql_reader" USING (true);
