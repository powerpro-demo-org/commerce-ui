// Someone applies for a role that takes applications through this process: the application row is the fact
// role_application.submitted (a dry run is rolled back). The role is one the org already set up that way -- its
// Approval process is this one (Access › Role): roles are written only through the platform's Access forms, so a
// scenario can't make one. The applicant is named (a setup runs as the engine, with no signed-in user, and the column
// defaults to the signed-in user): one of the org's users who doesn't hold the role and has no open application for it.
const process = await context.api.db.query.public.bpmn.findFirst({ where: { name: "Role application process" }, select: { id: true } });
if (!process) throw new Error("The Role application process isn't installed");
const role = await context.api.db.query.public.role.findFirst({ where: { application_bpmn_id: process.id }, select: { id: true, name: true } });
if (!role) throw new Error("No role takes applications yet: set a role's Approval process to Role application process first (Access › Role)");

const members = await context.api.db.query.public.user_role.findMany({ where: { role_id: role.id }, select: { user_id: true } });
const open = await context.api.db.query.hr.role_application.findMany({ where: { role_id: role.id, status: "submitted" }, select: { applicant: true } });
const taken = new Set([...members.map((m) => m.user_id), ...open.map((a) => a.applicant)]);
const users = await context.api.db.query.public.user_profile.findMany({ orderBy: [{ id: "asc" }], select: { id: true } });
const applicant = users.find((user) => !taken.has(user.id));
if (!applicant) throw new Error(`Everyone in this org already holds ${role.name} or has applied for it`);

const { data } = await context.api.db.row.insert({
	table: "hr.role_application",
	data: { role_id: role.id, applicant: applicant.id, reason: "I have run the night shift for a year" },
});
return { table: "hr.role_application", id: data[0].id };
