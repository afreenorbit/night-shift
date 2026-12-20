// Runs one flag workflow (or, with "janitor", one SonarQube janitor job) with fake deps in its own process,
// so a test can kill it mid-way.
// Usage: node flag-workflow-child.mjs <directory> pause|resume [flag|janitor]
// Every dep call is appended to <directory>/calls.txt before it runs; in "pause" mode the wait for
// SonarQube never ends, so the process sits inside the publish step until it is killed.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { functionModel } from "@future-agi/omega-core/testing";
import { runFlagWorkflow } from "../../src/flag-workflow.mjs";
import { runJanitorWorkflow } from "../../src/janitor-workflow.mjs";
import { createFakeDeps, mainIssues } from "./fake-crew.mjs";

const [directory, mode, kind = "flag"] = process.argv.slice(2);
const fake = createFakeDeps({
  onCall: (name) => appendFileSync(join(directory, "calls.txt"), `${name}\n`),
  overrides: mode === "pause"
    ? { waitForPullRequestAnalysis: async () => {
      appendFileSync(join(directory, "calls.txt"), "waitForPullRequestAnalysis\n");
      await new Promise(() => setInterval(() => {}, 1000));
    } }
    : {}
});
const model = functionModel({ respond: () => "Noted from the recorded facts." });
const resume = mode === "resume";
const outcome = kind === "janitor"
  ? await runJanitorWorkflow({
    directory, job: "sonar-pricing", file: "sample-app/src/pricing.mjs",
    issues: mainIssues.filter((issue) => issue.file === "sample-app/src/pricing.mjs"), model, deps: fake.deps, resume
  })
  : await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model, deps: fake.deps, resume });
if (outcome.status !== "succeeded") {
  console.error(JSON.stringify(outcome));
  process.exitCode = 1;
}
