// vars.fulfillment = the fulfillment row (fact fulfillment.released). Hands the fulfillment to its location's provider
// (commerce.fulfillment_submit). A provider refusing it marks it failed, and the fact fulfillment.failed arrives at the
// next step. Anything else fails the instance -- retry it; submitting again is idempotent.
const fulfillment = await context.api.actions.call("commerce.fulfillment_submit", { fulfillmentId: context.vars.fulfillment.id });
context.vars.fulfillment = fulfillment;
context.vars.submittedAt = new Date().toISOString();
