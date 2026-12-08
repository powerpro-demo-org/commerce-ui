-- A new request's amount is in its currency's smallest unit (the writer rounds; a rule doesn't change what it is given).
declare
  v_amount numeric := (ctx #>> '{row,amount}')::numeric;
begin
  return v_amount = commerce.round_money(v_amount, (
    select c.decimal_digits
      from commerce.payment p join commerce.currency c on c.id = p.currency_id
     where p.order_id = (ctx #>> '{row,order_id}')::uuid
  ));
end
