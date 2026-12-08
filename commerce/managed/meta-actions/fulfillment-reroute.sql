-- commerce.fulfillment_reroute: ship a fulfillment's lines from another location (ctx.args {fulfillmentId, locationId}) --
-- commerce.fulfillment_reroute: a new fulfillment there with the same lines and their stock, the old one canceled.
-- returns fulfillment_admin of the new one. CM400 no location, CM404 unknown, CM409 / RR409 wrong status / location /
-- not in stock there.
begin
  if nullif(ctx -> 'args' ->> 'locationId', '') is null then
    raise exception using errcode = 'CM400', message = 'locationId is required';
  end if;
  return commerce.fulfillment_reroute((ctx -> 'args' ->> 'fulfillmentId')::uuid, (ctx -> 'args' ->> 'locationId')::uuid) -> 'fulfillment';
end
