-- commerce.storefront_order_cancel (A5.5, the storefront on the public door): args {orderId}: commerce.customer_order_cancel_request (theirs only; the order process decides). Answers {order}.
begin
  return commerce.customer_order_cancel_request(commerce.input_uuid(ctx -> 'args' -> 'orderId', 'orderId'));
end
