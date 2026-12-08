/*
 * Table-driven samples for the storefront helpers. Money math itself lives in Postgres
 * (samples: commerce/smokes/samples/).
 * Run with: pnpm tsx commerce/lib/run-samples.ts
 */
import type { SampleResult } from "./sample-result";
import { runStoreSamples } from "./store.samples";

export type { SampleResult } from "./sample-result";

export function runSamples(): SampleResult[] {
  return runStoreSamples();
}
