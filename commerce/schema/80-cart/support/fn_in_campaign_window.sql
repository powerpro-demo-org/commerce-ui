--
-- commerce.in_campaign_window: a promotion outside a campaign is always in its window; one in a
-- campaign only while the campaign is live and p_now lies in [starts_at, ends_at) (NULL = open end).
--
CREATE OR REPLACE FUNCTION "commerce"."in_campaign_window"("p_campaign_id" uuid, "p_now" timestamp with time zone) RETURNS boolean
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT p_campaign_id IS NULL OR EXISTS (
    SELECT 1 FROM commerce.campaign c
    WHERE c.id = p_campaign_id AND c.deleted_at IS NULL
      AND (c.starts_at IS NULL OR c.starts_at <= p_now)
      AND (c.ends_at IS NULL OR p_now < c.ends_at)
  )
$$;
