import { createHash } from "node:crypto";
import { db } from "./db";
import { RowRuleError } from "./row-rule-error";

/*
 * Running code inside the local platform, where a script's `api` is the real one (actions, db, processes): the
 * workflows service runs a stored script by its hash (POST /dynamic-script/execute), the way the platform's own smokes
 * do. VITE_WORKFLOWS_API_URL and WORKFLOWS_API_TOKEN come from the platform's .env.
 */

const SCRATCH_FORM_ID = "00000000-0000-4000-8000-0000005c1a7c";

/** POST to the workflows service. */
export async function workflows(path: string, body: unknown): Promise<{ status: number; json: any }> {
	const res = await fetch(`${process.env.VITE_WORKFLOWS_API_URL}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.WORKFLOWS_API_TOKEN}` },
		body: JSON.stringify(body),
	});
	return { status: res.status, json: await res.json().catch(() => null) };
}

/**
 * Stores `script` as a button of a scratch form for as long as `run` takes (the service runs only stored scripts),
 * then removes it.
 */
export async function withStoredScript<T>(script: string, run: (scriptSha256: string, button: { formId: string; buttonId: string }) => Promise<T>): Promise<T> {
	const sha = createHash("sha256").update(script).digest("hex");
	const entity = { type: "button", attributes: { label: "Stored script", onClick: script } };
	await db.raw(
		`insert into public.form_definition (id, title, meta_table_id, meta_schema_id, app_schema_id, uischema)
		 select ?, 'Stored scripts (tools and smokes)', t.id, t.schema_id, t.schema_id, jsonb_build_object('root', '[]'::jsonb, 'entities', jsonb_build_object(?::text, ?::jsonb))
		   from public.meta_table t where t.schema_physical_id = 'public' and t.physical_id = 'form_definition'
		 on conflict (id) do update set uischema = jsonb_set(form_definition.uischema, array['entities', ?::text], ?::jsonb)`,
		[SCRATCH_FORM_ID, sha, JSON.stringify(entity), sha, JSON.stringify(entity)],
	);
	try {
		return await run(sha, { formId: SCRATCH_FORM_ID, buttonId: sha });
	} finally {
		await db.raw("update public.form_definition set uischema = uischema #- array['entities', ?::text] where id = ?", [sha, SCRATCH_FORM_ID]);
		await db.raw("delete from public.form_definition where id = ? and uischema -> 'entities' = '{}'::jsonb", [SCRATCH_FORM_ID]);
	}
}

/** Runs a script in the workflows service: its answer (status, json). */
export const runScript = (script: string) => withStoredScript(script, (scriptSha256) => workflows("/dynamic-script/execute", { scriptSha256, context: {} }));

/**
 * Calls an action as a process would (api.actions.call): its result, or the refusal as a RowRuleError (code, status),
 * which the script hands back as data since the service answers a thrown error with its message only.
 */
export async function callAction<T>(name: string, ctx: Record<string, unknown>): Promise<T> {
	const script = `try { return { ok: await context.api.actions.call(${JSON.stringify(name)}, ${JSON.stringify(ctx)}) }; } catch (error) { return { refused: { name: error?.name, code: error?.code, message: error?.message } }; }`;
	const { status, json } = await runScript(script);
	if (status !== 200) throw new Error(`${name}: the workflows service answered ${status} ${JSON.stringify(json)}`);
	const answer = json?.result as { ok?: T; refused?: { name?: string; code?: string; message?: string } };
	if (answer.refused) {
		if (answer.refused.name === "RowRuleError" && answer.refused.code) throw new RowRuleError(answer.refused.code, answer.refused.message ?? "Refused");
		throw new Error(answer.refused.message ?? `${name} failed`);
	}
	return answer.ok as T;
}
