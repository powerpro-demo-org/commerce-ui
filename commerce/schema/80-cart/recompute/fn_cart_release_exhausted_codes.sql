--
-- commerce.cart_release_exhausted_codes: an entered code whose promotion was skipped outright (limit or
-- usage budget reached, nothing applied) leaves the cart, so the shopper sees it gone instead of a code
-- that silently does nothing. Returns how many codes it removed.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_release_exhausted_codes"("p_cart_id" uuid, "p_actions" jsonb) RETURNS integer
    LANGUAGE "sql" VOLATILE
    AS $$
  WITH actions AS (
    SELECT a FROM jsonb_array_elements(coalesce(p_actions, '[]'::jsonb)) AS a
  ),
  exhausted AS (
    SELECT DISTINCT a ->> 'code' AS code FROM actions
    WHERE a ->> 'action' IN ('promotionLimitExceeded', 'campaignBudgetExceeded')
    EXCEPT
    SELECT a ->> 'code' FROM actions
    WHERE a ->> 'action' IN ('addItemAdjustment', 'addShippingAdjustment')
  ),
  released AS (
    DELETE FROM commerce.cart_promotion cp
    USING commerce.promotion p, exhausted e
    WHERE cp.cart_id = p_cart_id AND cp.promotion_id = p.id AND p.code = e.code
    RETURNING 1
  )
  SELECT count(*)::integer FROM released
$$;
