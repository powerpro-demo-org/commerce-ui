--
-- commerce._refund: pg_graphql computed relationship -- a refund request's refund as one object,
-- refund_requestCollection { refund { status failure succeeded_at } }. A request may have several refunds (refused ones
-- stay failed, a retry writes the next), at most one not failed: that one when there is one (pending: the provider is on
-- it; succeeded: done), else the latest failed (why, until it is retried). Not by time alone: refunds written in one
-- transaction (a dry run) share their created_at.
--
CREATE OR REPLACE FUNCTION "commerce"."_refund"("rec" "commerce"."refund_request") RETURNS "commerce"."payment_refund"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT * FROM commerce.payment_refund WHERE refund_request_id = rec.id
  ORDER BY status <> 'failed' DESC, failed_at DESC, created_at DESC, id DESC LIMIT 1
$$;
