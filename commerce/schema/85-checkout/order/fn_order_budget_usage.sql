--
-- commerce.order_budget_usage: what a new order adds to each campaign budget it touches --
-- usage budgets +1 per promotion of the campaign it used, spend budgets + what those promotions discounted.
--
CREATE OR REPLACE FUNCTION "commerce"."order_budget_usage"("p_order_id" uuid)
    RETURNS TABLE ("budget_id" uuid, "amount" numeric)
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT b.id, CASE b.type WHEN 'usage' THEN count(*)::numeric ELSE sum(u.spent) END
  FROM commerce.order_promotion_usage(p_order_id) u
  JOIN commerce.campaign_budget b ON b.campaign_id = u.campaign_id
  GROUP BY b.id, b.type
$$;
