--
-- payment_void's rules, for every writer (canceling an order, the provider-call worker, a form, a script):
--   INSERT  under the payment's lock; pending; only an authorization nothing captured can be released. The no-charge
--           test provider ('system') has nothing to call: its void succeeds right away.
--   UPDATE  pending -> succeeded | failed (provider_call_transition); the payment never changes.
-- Deleting is not a transition (only the payment's cascade deletes voids); who may write at all is a grant.
--
CREATE OR REPLACE FUNCTION "commerce"."payment_void_guard"() RETURNS trigger
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
DECLARE
  v_payment commerce.payment;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.payment_id <> OLD.payment_id THEN
      RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A void''s payment never changes';
    END IF;
    IF commerce.provider_call_transition('void', OLD.status, NEW.status) THEN
      NEW.succeeded_at := CASE WHEN NEW.status = 'succeeded' THEN coalesce(NEW.succeeded_at, now()) END;
      NEW.failed_at := CASE WHEN NEW.status = 'failed' THEN coalesce(NEW.failed_at, now()) END;
      NEW.failure := CASE WHEN NEW.status = 'failed' THEN coalesce(nullif(btrim(NEW.failure), ''), 'No reason given') END;
    END IF;
    RETURN NEW;
  END IF;

  SELECT * INTO v_payment FROM commerce.payment WHERE id = NEW.payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Payment not found';
  END IF;
  v_payment := commerce.payment_lock_for_order(v_payment.order_id);
  IF NEW.status <> 'pending' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A void starts pending';
  END IF;
  IF EXISTS (SELECT 1 FROM commerce.payment_capture c WHERE c.payment_id = v_payment.id AND c.status <> 'failed') THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'This payment was captured; there is no authorization to release';
  END IF;
  IF commerce.payment_provider_code(v_payment.provider_id) = 'system' THEN
    NEW.status := 'succeeded';
    NEW.succeeded_at := coalesce(NEW.succeeded_at, now());
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION "commerce"."payment_void_guard"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "payment_void_guard" ON "commerce"."payment_void";
CREATE TRIGGER "payment_void_guard" BEFORE INSERT OR UPDATE ON "commerce"."payment_void"
    FOR EACH ROW EXECUTE FUNCTION "commerce"."payment_void_guard"();
