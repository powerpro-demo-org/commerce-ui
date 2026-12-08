--
-- payment_refund's rules, for every writer (the refund call, the Stripe webhook, a form, a script):
--   INSERT  under the payment's lock. A pending refund carries out an approved refund request (its amount, reason and
--           note; left out = filled in), or is a refund of its own, and is at most what is still refundable
--           (payment_refundable). A succeeded one is a refund the provider reports (webhook: made in its dashboard).
--           The no-charge test provider ('system') has nothing to call: its refund succeeds right away.
--   UPDATE  pending -> succeeded | failed (provider_call_transition); payment, request and amount never change.
-- Deleting is not a transition (only cascades delete refunds); who may write at all is a grant.
--

CREATE OR REPLACE FUNCTION "commerce"."payment_refund_guard"() RETURNS trigger
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
DECLARE
  v_payment commerce.payment;
  v_request commerce.refund_request;
  v_left numeric;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.payment_id <> OLD.payment_id OR NEW.amount <> OLD.amount OR NEW.refund_request_id IS DISTINCT FROM OLD.refund_request_id THEN
      RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A refund''s payment, request and amount never change';
    END IF;
    IF commerce.provider_call_transition('refund', OLD.status, NEW.status) THEN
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
  -- The request already has its refund under way or done: this insert is a duplicate the unique index answers
  -- (ON CONFLICT returns that refund), not a second refund to check.
  IF NEW.refund_request_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM commerce.payment_refund r WHERE r.refund_request_id = NEW.refund_request_id AND r.status <> 'failed'
  ) THEN
    NEW.amount := coalesce(NEW.amount, (SELECT amount FROM commerce.refund_request WHERE id = NEW.refund_request_id));
    RETURN NEW;
  END IF;

  CASE NEW.status
    WHEN 'pending' THEN
      IF NEW.refund_request_id IS NOT NULL THEN
        SELECT * INTO v_request FROM commerce.refund_request WHERE id = NEW.refund_request_id FOR UPDATE;
        IF NOT FOUND OR v_request.order_id <> v_payment.order_id THEN
          RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Refund request not found';
        END IF;
        IF v_request.status <> 'approved' THEN
          RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = format('This refund request is %s, not approved', v_request.status);
        END IF;
        NEW.amount := coalesce(NEW.amount, v_request.amount);
        IF NEW.amount <> v_request.amount THEN
          RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A refund carries out its request''s amount';
        END IF;
        NEW.reason := coalesce(NEW.reason, v_request.reason::text);
        NEW.note := coalesce(NEW.note, v_request.note);
      END IF;
      v_left := commerce.payment_refundable(v_payment.id, NEW.refund_request_id);
      IF NEW.amount > v_left THEN
        RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = format('At most %s can be refunded',
          commerce.format_money(greatest(v_left, 0), (SELECT decimal_digits FROM commerce.currency WHERE id = v_payment.currency_id)));
      END IF;
      IF commerce.payment_provider_code(v_payment.provider_id) = 'system' THEN
        NEW.status := 'succeeded';
      END IF;
    WHEN 'succeeded' THEN
      NULL;
    ELSE
      RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A refund starts pending (or succeeded, when the provider reports it)';
  END CASE;
  NEW.succeeded_at := CASE WHEN NEW.status = 'succeeded' THEN coalesce(NEW.succeeded_at, now()) END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION "commerce"."payment_refund_guard"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "payment_refund_guard" ON "commerce"."payment_refund";
CREATE TRIGGER "payment_refund_guard" BEFORE INSERT OR UPDATE ON "commerce"."payment_refund"
    FOR EACH ROW EXECUTE FUNCTION "commerce"."payment_refund_guard"();
