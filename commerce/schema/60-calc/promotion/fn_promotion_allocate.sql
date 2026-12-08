--
-- commerce.promotion_allocate: how a promotion's value lands on its eligible lines.
-- An order-targeted promotion always allocates across; otherwise the method's allocation (default each).
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_allocate"("p_method" jsonb, "p_eligible" jsonb) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    WHEN p_method ->> 'target' = 'order' THEN commerce.promotion_allocate_across(p_method, p_eligible)
    WHEN coalesce(p_method ->> 'allocation', 'each') = 'across' THEN commerce.promotion_allocate_across(p_method, p_eligible)
    WHEN p_method ->> 'allocation' = 'once' THEN commerce.promotion_allocate_once(p_method, p_eligible)
    ELSE commerce.promotion_allocate_each(p_method, p_eligible)
  END
$$;
