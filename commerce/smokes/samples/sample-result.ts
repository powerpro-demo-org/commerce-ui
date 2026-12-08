export interface SampleResult {
	name: string;
	ok: boolean;
	detail?: string;
}

export function sampleResult(name: string, mismatches: string[]): SampleResult {
	return { name, ok: mismatches.length === 0, detail: mismatches.join("; ") || undefined };
}
