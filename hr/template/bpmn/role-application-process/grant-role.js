// Approved (the decision is already on the application): add the applicant to the role. public.role_grant reads both
// from this instance's application row and only lets the role's own approval process do it. Already a member: nothing
// changes, so a retry is safe.
await context.api.roles.grant();
