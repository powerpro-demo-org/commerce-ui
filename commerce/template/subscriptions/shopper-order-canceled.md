{{ event.cancel_reason == "customer_request" ? "As you asked, we canceled order **#" + event.display_id + "**." : (event.cancel_reason == "authorization_expiring" ? "We're sorry: we couldn't process order **#" + event.display_id + "** in time, so it was canceled." : "We're sorry: we had to cancel order **#" + event.display_id + "**.") }}

If you were charged, we refund the payment in full; otherwise the amount reserved on your card is released. Your bank may take a few days to show it.
