Good news: order **#{{ event.order.display_id }}** is on its way.

{{ event.tracking_url ? "[Track your parcel](" + event.tracking_url + ")" : (event.tracking_number ? "Tracking number: " + event.tracking_number : "") }}
