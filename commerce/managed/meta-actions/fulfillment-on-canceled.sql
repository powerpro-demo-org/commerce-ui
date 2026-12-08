-- A fulfillment was canceled (its order canceled, or rerouted -- a reroute has moved the stock it keeps already): the
-- reservations still on it are freed.
declare
  v_fulfillment jsonb := ctx -> 'payload';
begin
  delete from commerce.reservation r using commerce.fulfillment_item fi
   where fi.id = r.fulfillment_item_id and fi.fulfillment_id = (v_fulfillment ->> 'id')::uuid;
  return null;
end
