--
-- commerce.customer_for_email: the customer of an email, added when there is none (A5.4). Checkout gives every
-- storefront order its customer this way, signed in or not, so the shopper emails (template/subscriptions/shopper-*)
-- reach them through order.customer_id, and signing in later with that email (the storefront realm) finds the same
-- account with its orders. NULL for no email.
--
CREATE OR REPLACE FUNCTION "commerce"."customer_for_email"("p_email" text) RETURNS uuid
    LANGUAGE "sql"
    AS $$
  INSERT INTO commerce.customer (email)
  SELECT lower(btrim(p_email)) WHERE nullif(btrim(p_email), '') IS NOT NULL
  ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
  RETURNING id
$$;
