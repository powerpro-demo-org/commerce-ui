--
-- commerce.order_promotion_usage: the promotions an order used and what each discounted (sum of its
-- item and shipping adjustment amounts, in the order's currency).
--
CREATE OR REPLACE FUNCTION "commerce"."order_promotion_usage"("p_order_id" uuid)
    RETURNS TABLE ("promotion_id" uuid, "campaign_id" uuid, "spent" numeric)
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT a.promotion_id, p.campaign_id, sum(a.amount)
  FROM (
    SELECT la.promotion_id, la.amount
    FROM commerce.order_line_item_adjustment la JOIN commerce.order_line_item li ON li.id = la.item_id
    WHERE li.order_id = p_order_id
    UNION ALL
    SELECT sa.promotion_id, sa.amount
    FROM commerce.order_shipping_method_adjustment sa JOIN commerce.order_shipping_method sm ON sm.id = sa.shipping_method_id
    WHERE sm.order_id = p_order_id
  ) a
  JOIN commerce.promotion p ON p.id = a.promotion_id
  GROUP BY a.promotion_id, p.campaign_id
$$;
