/** The seeded processes' bpmn ids (template/bpmn/). */
export const SEED_PROCESSES = {
	order: "5a3f0a8e-0001-4c6e-9a51-000000000001",
	fulfillment: "5a3f0a8e-0001-4c6e-9a51-000000000002",
	refund: "5a3f0a8e-0001-4c6e-9a51-000000000003",
} as const;

const API = process.env.VITE_WORKFLOWS_API_URL;
const TOKEN = process.env.WORKFLOWS_API_TOKEN;

/** Publishes a version, what the admin's Publish does. */
export async function deploy(versionId: string): Promise<void> {
	const res = await fetch(`${API}/bpmn/lifecycle/transition`, {
		method: "POST",
		headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
		body: JSON.stringify({ versionId, action: "deploy", options: { setCurrent: true } }),
	});
	if (res.status !== 200) throw new Error(`deploy ${versionId}: ${res.status} ${await res.text()}`);
}

/** Drains meta_dispatch now; it would otherwise wait for its 1-minute schedule. */
export async function drain(): Promise<void> {
	await fetch(`${API}/meta-dispatch/drain`, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}` } });
}
