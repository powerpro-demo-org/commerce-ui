-- draft -> pending: an order we ship has a complete shipping address (one the marketplace fulfills itself doesn't need
-- one here).
begin
  return coalesce((ctx #>> '{row,fulfilled_by_channel}')::boolean, false)
      or commerce.address_is_complete(ctx #> '{row,shipping_address}');
end
