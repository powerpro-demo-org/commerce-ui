// Staff chose another location ("Reroute" on the "Fulfillment failed" task, `rerouteTo` in the context).
// commerce.fulfillment_reroute moves the lines and their stock there and releases the new fulfillment (fact fulfillment.released), which starts
// its own process; this one ends. A refusal (that location ran out meanwhile) goes back to staff.
const { rerouteTo } = context.vars;
const fulfillmentId = context.vars.fulfillment.id;
try {
	const rerouted = await context.api.actions.call("commerce.fulfillment_reroute", { fulfillmentId, locationId: rerouteTo });
	context.vars.reroute = { to: rerouted.id, locationId: rerouteTo, at: new Date().toISOString() };
} catch (error) {
	if (error.name !== "RowRuleError") throw error;
	context.api.log("warn", `Fulfillment ${fulfillmentId}: reroute refused (${error.code}): ${error.message}`);
	context.vars.reroute = { refused: error.message, locationId: rerouteTo, at: new Date().toISOString() };
}
