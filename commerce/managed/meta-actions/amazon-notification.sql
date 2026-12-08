-- Amazon pushed an ORDER_CHANGE (received fact amazon.notification, ctx.payload = {notification}). The channel is the
-- active Amazon one on the connection it came through (ctx.origin.connection: one seller account in one region) that
-- sells in the notification's marketplace. An order Amazon has
-- released (Unshipped, PartiallyShipped, Shipped) that commerce doesn't have yet goes to the one import path:
-- amazon.order_changed {source: push} (meta-actions/amazon-order-import reads it after commit). Anything else -- a
-- Pending or Canceled order, one we have, a marketplace no channel sells in -- needs nothing (answered 200).
declare
  v_change jsonb := ctx -> 'payload' -> 'notification' -> 'Payload' -> 'OrderChangeNotification';
  v_order_id text := v_change ->> 'AmazonOrderId';
  v_marketplace text := v_change -> 'Summary' ->> 'MarketplaceId';
  v_channel uuid;
begin
  if v_change -> 'Summary' ->> 'OrderStatus' not in ('Unshipped', 'PartiallyShipped', 'Shipped') then
    return null;
  end if;
  select ch.id into v_channel
    from commerce.sales_channel ch
   where ch.connection_physical_id = ctx #>> '{origin,connection,physicalId}'
     and ch.kind = 'amazon' and ch.is_active and ch.config ->> 'marketplaceId' = v_marketplace;
  if v_channel is null then
    raise warning 'Amazon order % (marketplace %): no active Amazon channel on this connection sells there', v_order_id, v_marketplace;
    return null;
  end if;
  if exists (select 1 from commerce."order" where sales_channel_id = v_channel and external_id = v_order_id) then
    return null;
  end if;
  -- amazon.order_changed (facts/amazon-order-changed.json)
  perform public.meta_fact_emit('5a3f0a8e-000f-4c6e-9a51-000000000010', jsonb_build_object('channelId', v_channel, 'orderId', v_order_id, 'source', 'push'), ctx -> 'origin');
  return null;
end
