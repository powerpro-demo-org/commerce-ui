{{ event.customer.first_name ? "Thank you, " + event.customer.first_name + "!" : "Thank you!" }}

Order **#{{ event.display_id }}** is confirmed. We'll email you again when it ships.

**Total:** {{ event.total | money(event.currency.code) }}

**Shipping to:** {{ event.shipping_address.first_name }} {{ event.shipping_address.last_name }}, {{ event.shipping_address.address_1 }}{{ event.shipping_address.address_2 ? ", " + event.shipping_address.address_2 : "" }}, {{ event.shipping_address.postal_code }} {{ event.shipping_address.city }}
