// Staff gave the refund up ("Refund failed" -> Give up): the request is canceled; nothing was given back.
await context.api.db.row.update({ table: "commerce.refund_request", id: context.vars.refundRequest.id, data: { status: "canceled" } });
