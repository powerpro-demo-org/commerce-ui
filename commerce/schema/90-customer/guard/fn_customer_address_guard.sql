--
-- customer_address's rules, for every writer (the storefront's Address form on the public door, a staff form, checkout's
-- customer_address_remember):
--   INSERT / UPDATE  the address has only an address's fields, texts of up to 200 characters; it is complete
--                    (address_is_complete) and its codes lowercase; under the customer's lock,
--                    the first address is the default, and a new default takes over from the old one (at most one:
--                    customer_address_one_default); unsetting the default keeps it -- another one becomes the default instead.
--   DELETE           removing the default makes the most recently changed one the default (customer_address_promote,
--                    after the delete; not when the customer itself is going).
-- Whose rows they are is RLS (48-customer.sql). SECURITY DEFINER: moving the default writes the customer's other rows.
--
CREATE OR REPLACE FUNCTION "commerce"."customer_address_guard"() RETURNS trigger
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
BEGIN
  PERFORM 1 FROM commerce.customer WHERE id = NEW.customer_id FOR UPDATE;
  IF TG_OP = 'UPDATE' AND NEW.customer_id <> OLD.customer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'An address stays with its customer';
  END IF;
  NEW.address := NEW.address
    || jsonb_build_object('country_code', lower(NEW.address ->> 'country_code'))
    || CASE WHEN NEW.address ? 'province_code' THEN jsonb_build_object('province_code', lower(NEW.address ->> 'province_code')) ELSE '{}'::jsonb END;
  IF EXISTS (SELECT 1 FROM jsonb_each(NEW.address) f
              WHERE f.key NOT IN ('first_name', 'last_name', 'company', 'address_1', 'address_2', 'city', 'postal_code',
                                  'province_code', 'country_code', 'phone')
                 OR jsonb_typeof(f.value) NOT IN ('string', 'null') OR char_length(f.value #>> '{}') > 200) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'An address has a name, company, two street lines, city, postal code, province, country and phone, each a text of up to 200 characters';
  END IF;
  IF NOT commerce.address_is_complete(NEW.address) OR (NEW.address ->> 'country_code') !~ '^[a-z]{2}$' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'Add a name, street, city, postal code and country';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.is_default := NEW.is_default OR NOT EXISTS (SELECT 1 FROM commerce.customer_address WHERE customer_id = NEW.customer_id AND is_default);
  ELSIF OLD.is_default AND NOT NEW.is_default AND pg_trigger_depth() = 1 THEN
    -- The default moves by making another one the default (below, a nested write), never by unsetting it.
    NEW.is_default := true;
  END IF;
  IF NEW.is_default THEN
    UPDATE commerce.customer_address SET is_default = false WHERE customer_id = NEW.customer_id AND is_default AND id <> NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION "commerce"."customer_address_guard"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "customer_address_guard" ON "commerce"."customer_address";
CREATE TRIGGER "customer_address_guard" BEFORE INSERT OR UPDATE ON "commerce"."customer_address"
    FOR EACH ROW EXECUTE FUNCTION "commerce"."customer_address_guard"();

CREATE OR REPLACE FUNCTION "commerce"."customer_address_promote"() RETURNS trigger
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
BEGIN
  PERFORM 1 FROM commerce.customer WHERE id = OLD.customer_id FOR UPDATE;
  IF OLD.is_default AND FOUND THEN
    UPDATE commerce.customer_address SET is_default = true
     WHERE id = (SELECT id FROM commerce.customer_address WHERE customer_id = OLD.customer_id ORDER BY updated_at DESC, id LIMIT 1);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION "commerce"."customer_address_promote"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "customer_address_promote" ON "commerce"."customer_address";
CREATE TRIGGER "customer_address_promote" AFTER DELETE ON "commerce"."customer_address"
    FOR EACH ROW EXECUTE FUNCTION "commerce"."customer_address_promote"();
