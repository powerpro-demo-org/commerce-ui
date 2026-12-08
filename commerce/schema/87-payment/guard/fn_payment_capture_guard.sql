--
-- payment_capture's rules, for every writer (the capture call, the Stripe webhook, a form, a script):
--   INSERT  under the payment's lock; its authorization not released. A pending capture is the whole authorized
--           amount (v1: once, in full; left out = filled in). A succeeded one is a capture the provider reports
--           (webhook): at most the authorized amount. The no-charge test provider ('system') has nothing to call:
--           its capture succeeds right away.
--   UPDATE  pending -> succeeded | failed (provider_call_transition); payment and amount never change.
-- Deleting is not a transition (only the payment's cascade deletes captures); who may write at all is a grant.
--

CREATE OR REPLACE FUNCTION "commerce"."payment_capture_guard"() RETURNS trigger
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
DECLARE
  v_payment commerce.payment;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.payment_id <> OLD.payment_id OR NEW.amount <> OLD.amount THEN
      RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A capture''s payment and amount never change';
    END IF;
    IF commerce.provider_call_transition('capture', OLD.status, NEW.status) THEN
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
  -- The payment's capture is already under way or done: this insert is a duplicate the unique index answers
  -- (ON CONFLICT returns that capture), not a second capture to check.
  IF EXISTS (SELECT 1 FROM commerce.payment_capture c WHERE c.payment_id = v_payment.id AND c.status <> 'failed') THEN
    NEW.amount := coalesce(NEW.amount, v_payment.amount);
    RETURN NEW;
  END IF;
  IF v_payment.canceled_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'The payment authorization was released and can no longer be captured';
  END IF;

  CASE NEW.status
    WHEN 'pending' THEN
      NEW.amount := coalesce(NEW.amount, v_payment.amount);
      IF NEW.amount <> v_payment.amount THEN
        RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A payment is captured once, in full';
      END IF;
      IF commerce.payment_provider_code(v_payment.provider_id) = 'system' THEN
        NEW.status := 'succeeded';
      END IF;
    WHEN 'succeeded' THEN
      IF NEW.amount IS NULL OR NEW.amount > v_payment.amount THEN
        RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A capture can''t exceed the authorized amount';
      END IF;
    ELSE
      RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A capture starts pending (or succeeded, when the provider reports it)';
  END CASE;
  NEW.succeeded_at := CASE WHEN NEW.status = 'succeeded' THEN coalesce(NEW.succeeded_at, now()) END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION "commerce"."payment_capture_guard"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "payment_capture_guard" ON "commerce"."payment_capture";
CREATE TRIGGER "payment_capture_guard" BEFORE INSERT OR UPDATE ON "commerce"."payment_capture"
    FOR EACH ROW EXECUTE FUNCTION "commerce"."payment_capture_guard"();
