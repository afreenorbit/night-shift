// Runs one flag workflow with fake deps in its own process, so a test can kill it mid-way.
// Usage: node flag-workflow-child.mjs <directory> pause|resume
// Every dep call is appended to <directory>/calls.txt before it runs; in "pause" mode the wait for
// SonarQube never ends, so the process sits inside the publish step until it is killed.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { functionModel } from "@future-agi/omega-core/testing";
import { runFlagWorkflow } from "../../src/flag-workflow.mjs";
import { createFakeDeps } from "./fake-crew.mjs";

const [directory, mode] = process.argv.slice(2);
const fake = createFakeDeps({
  onCall: (name) => appendFileSync(join(directory, "calls.txt"), `${name}\n`),
  overrides: mode === "pause"
    ? { waitForBranchAnalysis: async () => {
      appendFileSync(join(directory, "calls.txt"), "waitForBranchAnalysis\n");
      await new Promise(() => setInterval(() => {}, 1000));
    } }
    : {}
});
const model = functionModel({ respond: () => "Noted from the recorded facts." });
const outcome = await runFlagWorkflow({
  directory, flag: "rounding_v2", keep: true, model, deps: fake.deps, resume: mode === "resume"
});
if (outcome.status !== "succeeded") {
  console.error(JSON.stringify(outcome));
  process.exitCode = 1;
}
