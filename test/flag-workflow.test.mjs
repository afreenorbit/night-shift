import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { functionModel, scriptedModel } from "@future-agi/omega-core/testing";
import { runFlagWorkflow, SONAR_WAIT_MS } from "../src/flag-workflow.mjs";
import { createFakeDeps, failedGate, passedGate, sampleIssue } from "./helpers/fake-crew.mjs";

async function tempDir(context) {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-flag-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  return directory;
}

function crewModel() {
  return scriptedModel({
    turns: [
      "SCOUT BRIEF: pricing.mjs keeps the on branch; pricing.test.mjs has one legacy test.",
      "The gate passed with no issues, so the change may be merged.",
      "rounding_v2 was retired and merged after one Tirion round."
    ]
  });
}

test("a clean flag goes from scan to merge, with each step recorded", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps();
  const model = crewModel();
  const logs = [];
  const outcome = await runFlagWorkflow({
    directory, flag: "rounding_v2", keep: true, model, deps: fake.deps,
    log: (role, message, data) => { logs.push({ role, message, data }); }
  });

  assert.equal(outcome.status, "succeeded", JSON.stringify(outcome));
  const result = outcome.output;
  assert.equal(result.outcome, "merged");
  assert.equal(result.flag, "rounding_v2");
  assert.equal(result.keep, true);
  assert.equal(result.branch, "night-shift/rounding_v2");
  assert.equal(result.build.status, "ready");
  assert.equal(result.build.rounds, 1);
  assert.deepEqual(result.build.tirionSessions, ["sess_1"]);
  assert.equal(result.publish.status, "passed");
  assert.equal(result.publish.sha, "1".repeat(40));
  assert.equal(result.publish.fixRounds, 0);
  assert.equal(result.merge.status, "merged");
  assert.equal(result.merge.sha, "f".repeat(40));
  assert.equal(result.notes, "rounding_v2 was retired and merged after one Tirion round.");
  assert.equal(result.gatekeeper, "The gate passed with no issues, so the change may be merged.");
  assert.equal(result.workspaceClosed, true);
  assert.equal(model.calls, 3);

  assert.deepEqual(fake.names(), [
    "grepFlag", "openWorkspace", "runTirion", "checkScope", "runTests", "commitAndPush",
    "waitForBranchAnalysis", "readBranchGate", "readBranchIssues", "readBranchGate", "mergeToMain", "closeWorkspace"
  ]);
  const call = (name) => fake.calls.find((entry) => entry.name === name).args;
  assert.equal(call("openWorkspace").dir, join(directory, "work"));
  assert.equal(call("runTirion").storePath, join(directory, "subagents.json"));
  assert.match(call("runTirion").task, /SCOUT BRIEF: pricing\.mjs keeps the on branch/);
  assert.match(call("runTirion").task, /- sample-app\/src\/pricing\.mjs/);
  assert.match(call("runTirion").task, /No inline code: no `node -e`/);
  assert.deepEqual(call("waitForBranchAnalysis"), { branch: "night-shift/rounding_v2", revision: "1".repeat(40), timeoutMs: SONAR_WAIT_MS });
  assert.deepEqual(call("readBranchIssues").files, ["sample-app/src/pricing.mjs"]);
  assert.match(model.requests[0].messages.at(-1).content, /sample-app\/src\/pricing\.mjs:3/);

  const lines = logs.map(({ role, message }) => `${role}: ${message}`);
  assert.ok(lines.includes("Tirion: removed `rounding_v2` in 1 file (round 1, sess_1)"), lines.join("\n"));
  assert.ok(lines.includes("Merger: merged `rounding_v2` into main as fffffff"), lines.join("\n"));
  assert.ok(lines.some((line) => line.startsWith("SonarQube: waiting for the analysis of night-shift/rounding_v2")));
  const finishedSteps = logs.filter(({ data }) => data.step).map(({ data }) => data.step);
  assert.deepEqual(finishedSteps, ["scan", "scout", "workspace", "build", "publish", "gatekeeper", "merge", "reviewer", "result"]);
  assert.ok(logs.every(({ data }) => data.flag === "rounding_v2"));

  const saved = JSON.parse(await readFile(join(directory, "result.json"), "utf8"));
  assert.deepEqual(saved, outcome);
  const again = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model, deps: fake.deps, resume: true });
  assert.deepEqual(again, outcome);
  assert.equal(fake.count("grepFlag"), 1, "a finished flag is not run again");
});

test("failed local checks get one Tirion retry with the failures", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({ tests: [{ ok: false, output: "not ok 1 - rounds to cents" }, { ok: true, output: "pass 9" }] });
  const outcome = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
  const result = outcome.output;
  assert.equal(result.outcome, "merged");
  assert.equal(result.build.rounds, 2);
  assert.deepEqual(result.build.tirionSessions, ["sess_1", "sess_2"]);
  assert.equal(result.build.history[0].tests.ok, false);
  assert.match(result.build.history[0].tests.output, /not ok 1/);
  const tasks = fake.calls.filter(({ name }) => name === "runTirion").map(({ args }) => args.task);
  assert.doesNotMatch(tasks[0], /Previous attempt failed/);
  assert.match(tasks[1], /## Previous attempt failed/);
  assert.match(tasks[1], /not ok 1 - rounds to cents/);
});

test("a change that fails its checks twice is never published or merged", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({
    scopes: [{ ok: false, changedFiles: ["sample-app/src/pricing.mjs"], problems: ["flag rounding_v2 still appears in sample-app/src/pricing.mjs"] }]
  });
  const outcome = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
  const result = outcome.output;
  assert.equal(result.outcome, "failed");
  assert.equal(result.build.status, "failed");
  assert.equal(result.build.rounds, 2);
  assert.deepEqual(result.build.problems, ["flag rounding_v2 still appears in sample-app/src/pricing.mjs"]);
  assert.equal(result.publish.status, "skipped");
  assert.equal(result.merge.status, "held");
  assert.equal(fake.count("runTirion"), 2);
  for (const name of ["commitAndPush", "waitForBranchAnalysis", "mergeToMain", "closeWorkspace"]) {
    assert.equal(fake.count(name), 0, name);
  }
});

test("a failing branch gate gets two SonarQube fix rounds, then the flag is blocked", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({ gates: [failedGate], issues: [[sampleIssue]] });
  const outcome = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
  const result = outcome.output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.status, "failed");
  assert.equal(result.publish.fixRounds, 2);
  assert.equal(result.publish.gate.status, "failed");
  assert.deepEqual(result.publish.issues, [sampleIssue]);
  assert.equal(result.publish.sha, "3".repeat(40));
  assert.match(result.publish.reason, /after 2 SonarQube fix rounds/);
  assert.equal(result.merge.status, "held");
  assert.equal(fake.count("mergeToMain"), 0, "nothing reaches main on a failed gate");
  assert.equal(fake.count("closeWorkspace"), 0);
  assert.equal(fake.count("runTirion"), 3);
  assert.equal(fake.count("commitAndPush"), 3);
  const fixTask = fake.calls.filter(({ name }) => name === "runTirion")[1].args.task;
  assert.match(fixTask, /## SonarQube issues to fix/);
  assert.match(fixTask, /javascript:S1481: Remove unused variable/);
  assert.match(fixTask, /new_coverage is 61\.0 \(threshold 80\)/);
});

test("a gate that passes after one fix round is merged", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({ gates: [failedGate, passedGate], issues: [[sampleIssue], []] });
  const outcome = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
  const result = outcome.output;
  assert.equal(result.outcome, "merged");
  assert.equal(result.publish.fixRounds, 1);
  assert.equal(result.publish.sha, "2".repeat(40));
  assert.deepEqual(result.publish.tirionSessions, ["sess_2"]);
  assert.equal(fake.count("mergeToMain"), 1);
});

test("no SonarQube analysis within 25 minutes blocks the flag", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({ analysis: { status: "timed_out", attempts: 50 } });
  const outcome = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
  const result = outcome.output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.status, "timed_out");
  assert.match(result.merge.reason, /within 25 minutes/);
  assert.equal(fake.count("readBranchGate"), 0);
  assert.equal(fake.count("mergeToMain"), 0);
});

test("the merge step re-reads the gate and holds when it no longer passes", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({ gates: [passedGate, failedGate] });
  const outcome = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
  assert.equal(outcome.output.outcome, "blocked");
  assert.equal(outcome.output.merge.status, "held");
  assert.equal(outcome.output.merge.gateRecheck, "failed");
  assert.equal(fake.count("mergeToMain"), 0);
});

test("a model outage leaves a note instead of failing the flag", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps();
  const model = functionModel({ respond: () => new Error("model unavailable") });
  const outcome = await runFlagWorkflow({
    directory, flag: "rounding_v2", keep: true, model, deps: fake.deps, agentRetry: { maxAttempts: 1 }
  });
  assert.equal(outcome.status, "succeeded", JSON.stringify(outcome));
  assert.equal(outcome.output.outcome, "merged");
  assert.match(outcome.output.notes, /Reviewer could not write notes/);
  assert.match(fake.calls.find(({ name }) => name === "runTirion").args.task, /Scout could not write a brief/);
});

test("a step that throws fails the workflow with the step named", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({ overrides: { openWorkspace: async () => { throw new Error("worktree is on another branch"); } } });
  const outcome = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
  assert.equal(outcome.status, "failed");
  assert.equal(outcome.step, "workspace");
  assert.match(outcome.error, /worktree is on another branch/);
  await assert.rejects(runFlagWorkflow({ directory, flag: "bad flag", keep: true, model: crewModel(), deps: fake.deps }), /Invalid flag name/);
});
