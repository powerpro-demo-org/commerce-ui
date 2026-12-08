// A void was asked for (row fact payment_void.requested): release the authorization at the payment's provider -- the
// connection named by the provider's code (stripe) -- and write the answer on the void. A refusal for good writes it
// failed with the provider's words; anything else (timeout, 5xx) is thrown on: the run is retried with the same
// idempotency key, and after its last try the void stays pending in Monitor › Dead letters. The webhook may have
// settled it meanwhile (Stripe's payment_intent.canceled): then there is nothing left to write.
const { api } = context;
const voidId = context.event.id;
const current = await api.db.query.commerce.payment_void.findFirst({ where: { id: voidId } });
if (current?.status !== "pending") return;
const payment = await api.db.query.commerce.payment.findFirst({ where: { id: current.payment_id } });
const provider = await api.db.query.commerce.payment_provider.findFirst({ where: { id: payment.provider_id } });

let outcome;
try {
	await api.connections[provider.code].voidAuthorization({ paymentIntentId: payment.data.reference });
	outcome = { status: "succeeded" };
} catch (error) {
	if (error.name !== "ConnectorRefusal") throw error;
	outcome = { status: "failed", failure: error.message };
}

const now = await api.db.query.commerce.payment_void.findFirst({ where: { id: voidId } });
if (now?.status === "pending") await api.db.row.update({ table: "commerce.payment_void", id: voidId, data: outcome });
