// Someone applies for a role that takes applications through this process: the application row is the fact
// role_application.submitted. The role is the scenario's own (a dry run is rolled back): it names Apply for a role as
// its form and this process as its approval process, so Grant role may add the applicant (public.role_grant). No
// hr.role_policy: anyone may apply. A setup runs as the engine, with no signed-in user, so the applicant (whose
// column defaults to the signed-in user) is named: any of the org's users.
const process = await context.api.db.query.public.bpmn.findFirst({ where: { name: "Role application process" }, select: { id: true } });
if (!process) throw new Error("The Role application process isn't installed");
const applicant = await context.api.db.query.public.user_profile.findFirst({ orderBy: [{ id: "asc" }], select: { id: true } });
if (!applicant) throw new Error("This org has no user to apply");
const { data: role } = await context.api.db.row.insert({
	table: "public.role",
	data: { name: "Scenario: Warehouse lead", application_form_id: "6c2b9e40-000a-4c6e-9a51-000000000001", application_bpmn_id: process.id },
});
const { data: application } = await context.api.db.row.insert({
	table: "hr.role_application",
	data: { role_id: role[0].id, applicant: applicant.id, reason: "I have run the night shift for a year" },
});
return { table: "hr.role_application", id: application[0].id };
