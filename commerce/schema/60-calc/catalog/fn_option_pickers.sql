--
-- commerce.option_pickers: a product's option pickers, derived from its variants -- each distinct
-- option title with its distinct values, both in order of first appearance (variants arrive sorted
-- by rank; within a variant, in its options object's key order).
--
-- p_variants: [{options: {"Size": "M", "Color": "Red"}}, ...]
-- returns     [{title: "Size", values: ["S", "M"]}, ...]
--
CREATE OR REPLACE FUNCTION "commerce"."option_pickers"("p_variants" jsonb) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  WITH pairs AS (
    SELECT e.key AS title, e.value #>> '{}' AS value, row_number() OVER (ORDER BY v.ord, e.ord) AS seq
    FROM jsonb_array_elements(coalesce(p_variants, '[]'::jsonb)) WITH ORDINALITY AS v(variant, ord)
    CROSS JOIN LATERAL jsonb_each(coalesce(v.variant -> 'options', '{}'::jsonb)) WITH ORDINALITY AS e(key, value, ord)
  ),
  distinct_values AS (
    SELECT title, value, min(seq) AS first_seq FROM pairs GROUP BY title, value
  ),
  titles AS (
    SELECT title, min(first_seq) AS first_seq, jsonb_agg(value ORDER BY first_seq) AS vals
    FROM distinct_values GROUP BY title
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('title', title, 'values', vals) ORDER BY first_seq), '[]'::jsonb)
  FROM titles
$$;
