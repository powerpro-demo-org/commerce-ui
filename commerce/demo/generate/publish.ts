import { db } from "@commerce/dev";
import { deploy, SEED_PROCESSES } from "./processes";

/** Publishes the seeded processes, as the admin's Publish does; the user agreed to this for local demo data (TASK-42). */
export async function publishProcesses(): Promise<void> {
	for (const bpmnId of Object.values(SEED_PROCESSES)) {
		const version = await db("bpmn_version").where({ bpmn_id: bpmnId }).orderBy("created_at", "desc").first("id", "status", "name");
		if (!version) throw new Error(`Process ${bpmnId} isn't installed`);
		if (version.status === "Deployed") continue;
		await deploy(version.id);
		// A fact starts only the current version: an order placed before this would start nothing.
		const current = await db("bpmn").where({ id: bpmnId }).first("current_version_id");
		if (current?.current_version_id !== version.id) throw new Error(`Process ${bpmnId}: published, but ${version.name} isn't current`);
		console.log(`published ${bpmnId} ${version.name}`);
	}
}
