// One-off runner for the storefront-helper samples. Not part of any tsconfig.
//   pnpm tsx commerce/lib/run-samples.ts
import { runSamples } from "./src/samples";

const results = runSamples();
for (const r of results) {
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `\n      ${r.detail}` : ""}`);
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
