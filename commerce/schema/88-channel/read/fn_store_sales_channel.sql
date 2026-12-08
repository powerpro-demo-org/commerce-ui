--
-- commerce.store_sales_channel: a sales channel as the API returns it (StoreSalesChannel), or NULL.
--   {id, kind, name, manageUrl, orderManagedBy}  -- manageUrl: where the BUYER manages the order on the marketplace
--   (config.buyerOrderUrl with {externalId} filled in, encoded), NULL for the storefront, without an external id, or when
--   not configured. config.sellerOrderUrl (staff's view, e.g. Seller Central) is for the admin side, never sent to shoppers.
--
CREATE OR REPLACE FUNCTION "commerce"."store_sales_channel"("p_channel_id" uuid, "p_external_id" text) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'id', c.id,
    'kind', c.kind,
    'name', c.name,
    'manageUrl', replace(c.config ->> 'buyerOrderUrl', '{externalId}', commerce.url_encode(p_external_id)),
    'orderManagedBy', c.order_managed_by
  )
  FROM commerce.sales_channel c
  WHERE c.id = p_channel_id
$$;
