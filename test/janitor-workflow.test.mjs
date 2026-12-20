import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { functionModel } from "@future-agi/omega-core/testing";
import { SONAR_WAIT_MS } from "../src/crew-kit.mjs";
import { matchTargetedIssues, runJanitorWorkflow } from "../src/janitor-workflow.mjs";
import { createFakeDeps, failedChecks, failedGate, mainIssues, passedChecks } from "./helpers/fake-crew.mjs";

const file = "sample-app/src/pricing.mjs";
const targeted = mainIssues.filter((issue) => issue.file === file);

async function tempDir(context) {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-janitor-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  return directory;
}

function model() {
  return functionModel({ respond: () => "Noted from the recorded facts." });
}

function run(directory, fake, extra = {}) {
  return runJanitorWorkflow({ directory, job: "sonar-pricing", file, issues: targeted, model: model(), deps: fake.deps, ...extra });
}

test("a janitor job fixes one file's issues and merges only on a passed gate with the issues gone", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps();
  const logs = [];
  const outcome = await run(directory, fake, { log: (role, message, data) => { logs.push({ role, message, data }); } });

  assert.equal(outcome.status, "succeeded", JSON.stringify(outcome));
  assert.equal(outcome.job, "sonar-pricing");
  const result = outcome.output;
  assert.equal(result.outcome, "merged");
  assert.equal(result.branch, "night-shift/sonar-pricing");
  assert.equal(result.file, file);
  assert.deepEqual(result.fixedIssues, targeted);
  assert.deepEqual(result.remainingIssues, []);
  assert.equal(result.publish.status, "passed");
  assert.equal(result.merge.status, "merged");
  assert.equal(result.workspaceClosed, true);

  assert.deepEqual(fake.names(), [
    "openWorkspace", "runTirion", "checkJanitorScope", "runTests", "commitAndPush",
    "findOrOpenPullRequest", "waitForPullRequestAnalysis", "waitForBranchChecks", "readPullRequestGate", "readPullRequestIssues",
    "getPullRequest", "readPullRequestGate", "readPullRequestIssues", "mergePullRequest", "updateLocalMain", "closeWorkspace"
  ]);
  const call = (name) => fake.calls.find((entry) => entry.name === name).args;
  assert.deepEqual(call("openWorkspace"), { dir: join(directory, "work"), flag: "sonar-pricing" });
  assert.deepEqual(call("checkJanitorScope"), { dir: join(directory, "work"), file });
  assert.deepEqual(call("readPullRequestIssues"), { pullRequestNumber: 1 });
  assert.deepEqual(call("waitForPullRequestAnalysis"), { pullRequestNumber: 1, revision: "1".repeat(40), timeoutMs: SONAR_WAIT_MS });
  assert.equal(call("findOrOpenPullRequest").title, "SonarQube janitor: fix 2 issues in sample-app/src/pricing.mjs");
  assert.match(call("findOrOpenPullRequest").body, /Tirion session: sess_1[\s\S]*Opened by the Night Shift crew/);
  assert.equal(call("commitAndPush").message, "SonarQube janitor: fix 2 issues in sample-app/src/pricing.mjs");
  const task = call("runTirion").task;
  assert.match(task, /Fix the open SonarQube issues listed below in `sample-app\/src\/pricing\.mjs`/);
  assert.match(task, /- sample-app\/src\/pricing\.mjs:38 \[MINOR\] javascript:S1488:/);
  assert.match(task, /- sample-app\/src\/pricing\.mjs:4 \[INFO\] javascript:S1135:/);
  assert.match(task, /the behaviour must not change/);
  assert.match(task, /No inline code: no `node -e`/);
  assert.match(task, /## Scout's brief\nNoted from the recorded facts\./);

  const lines = logs.map(({ role, message }) => `${role}: ${message}`);
  assert.ok(lines.includes("Scout: SonarQube janitor: 2 open issues in `sample-app/src/pricing.mjs` on main (javascript:S1135, javascript:S1488)"), lines.join("\n"));
  assert.ok(lines.includes("Tirion: SonarQube janitor changed `sample-app/src/pricing.mjs` for 2 issues, 1 file changed (round 1, sess_1)"), lines.join("\n"));
  assert.ok(lines.some((line) => line.startsWith("SonarQube: SonarQube janitor: PR #1 gate passed; 2 of 2 targeted issues gone")), lines.join("\n"));
  assert.ok(lines.includes("Merger: merged `sonar-pricing` into main as fffffff (PR #1: https://github.com/afreenorbit/night-shift/pull/1)"), lines.join("\n"));
  assert.deepEqual(logs.filter(({ data }) => data.step).map(({ data }) => data.step),
    ["scan", "scout", "workspace", "build", "publish", "gatekeeper", "merge", "reviewer", "result"]);
  assert.ok(logs.every(({ data }) => data.job === "sonar-pricing" && data.file === file));

  const saved = JSON.parse(await readFile(join(directory, "result.json"), "utf8"));
  assert.deepEqual(saved, outcome);
  assert.deepEqual(await run(directory, fake, { resume: true }), outcome);
  assert.equal(fake.count("openWorkspace"), 1, "a finished job is not run again");
});

test("a targeted issue still open on the branch blocks the job, even under a new key", async (context) => {
  const directory = await tempDir(context);
  const reKeyed = { ...targeted[0], key: "BRANCH-9", line: 40 };
  const fake = createFakeDeps({ issues: [[reKeyed]] });
  const result = (await run(directory, fake)).output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.status, "failed");
  assert.deepEqual(result.publish.fixedIssues, [targeted[1]]);
  assert.deepEqual(result.publish.remainingIssues, [targeted[0]]);
  assert.match(result.publish.reason, /^1 of the 2 targeted issues is still open on night-shift\/sonar-pricing$/);
  assert.equal(result.merge.status, "held");
  assert.deepEqual(result.fixedIssues, [], "nothing counts as fixed until it reaches main");
  assert.deepEqual(result.remainingIssues, targeted);
  assert.equal(fake.count("mergePullRequest"), 0);
  assert.equal(fake.count("commentOnPullRequest"), 1);
  assert.equal(fake.count("closeWorkspace"), 0);
});

test("any other issue on the pull request blocks the job", async (context) => {
  const other = { key: "N-1", rule: "javascript:S1481", message: "Remove unused variable", file: "sample-app/test/pricing.test.mjs", line: 2 };
  const fake = createFakeDeps({ issues: [[other]] });
  const result = (await run(await tempDir(context), fake)).output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.reason, "the pull request has 1 other open SonarQube issue");
  assert.deepEqual(result.publish.otherIssues, [other]);
  assert.equal(fake.count("mergePullRequest"), 0);
});

test("a failing branch gate blocks the job although the issues are gone", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({ gates: [failedGate] });
  const result = (await run(directory, fake)).output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.reason, "the pull request gate is failed");
  assert.equal(result.publish.fixedIssues.length, 2);
  assert.equal(result.merge.status, "held");
  assert.equal(fake.count("mergePullRequest"), 0);
  assert.equal(fake.count("runTirion"), 1, "the janitor has no SonarQube fix rounds");
});

test("a change outside the file and its tests fails twice and is never published", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({
    janitorScopes: [{
      ok: false, changedFiles: [file, "sample-app/src/cart.mjs"],
      problems: [`changed files other than ${file} and sample-app/test/: sample-app/src/cart.mjs`]
    }]
  });
  const result = (await run(directory, fake)).output;
  assert.equal(result.outcome, "failed");
  assert.equal(result.build.status, "failed");
  assert.equal(result.build.rounds, 2);
  assert.equal(result.publish.status, "skipped");
  assert.deepEqual(result.fixedIssues, []);
  assert.equal(fake.count("runTirion"), 2);
  for (const name of ["commitAndPush", "findOrOpenPullRequest", "mergePullRequest"]) assert.equal(fake.count(name), 0, name);
  const retry = fake.calls.filter(({ name }) => name === "runTirion")[1].args.task;
  assert.match(retry, /## Previous attempt failed/);
  assert.match(retry, /scope check: changed files other than sample-app\/src\/pricing\.mjs/);
});

test("no analysis within 25 minutes blocks the job; an unreadable issue list fails publishing", async (context) => {
  const timedOut = (await run(await tempDir(context), createFakeDeps({ analysis: { status: "timed_out", attempts: 50 } }))).output;
  assert.equal(timedOut.outcome, "blocked");
  assert.equal(timedOut.publish.status, "timed_out");
  assert.match(timedOut.merge.reason, /within 25 minutes/);

  const unreadable = createFakeDeps({ overrides: { readPullRequestIssues: async () => { throw new Error("HTTP 503"); } } });
  const result = (await run(await tempDir(context), unreadable)).output;
  assert.equal(result.outcome, "blocked");
  assert.match(result.publish.reason, /could not read the SonarQube issues of pull request #1: HTTP 503/);
  assert.equal(unreadable.count("mergePullRequest"), 0);
});

test("a GitHub Actions failure stops the SonarQube wait and gets up to two fix rounds", async (context) => {
  let waits = 0;
  // No analysis comes while CI fails: the wait ends only when the crew stops it.
  const blockedThenAnalysed = async ({ signal }) => {
    waits += 1;
    if (waits > 1) return { status: "analysed", attempts: 1 };
    await new Promise((resolve) => (signal.aborted ? resolve() : signal.addEventListener("abort", resolve, { once: true })));
    return { status: "cancelled", attempts: 2 };
  };
  const fake = createFakeDeps({ ci: [failedChecks, passedChecks], overrides: { waitForPullRequestAnalysis: blockedThenAnalysed } });
  const logs = [];
  const result = (await run(await tempDir(context), fake, { log: (role, message) => { logs.push(`${role}: ${message}`); } })).output;
  assert.equal(result.outcome, "merged");
  assert.equal(result.publish.fixRounds, 1);
  assert.equal(result.publish.history[0].ci.status, "failed");
  assert.equal(result.publish.history[0].fix.kind, "ci");
  assert.deepEqual(result.publish.tirionSessions, ["sess_2"]);
  const fixTask = fake.calls.filter(({ name }) => name === "runTirion")[1].args.task;
  assert.match(fixTask, /Fix the open SonarQube issues listed below in `sample-app\/src\/pricing\.mjs`/);
  assert.match(fixTask, /GitHub Actions failed `tests` \(Run npm test\) on night-shift\/sonar-pricing at 1111111/);
  assert.ok(logs.includes("Checks: GitHub Actions failed `tests` (Run npm test) on night-shift/sonar-pricing at 1111111"), logs.join("\n"));

  const alwaysFailing = createFakeDeps({
    ci: [failedChecks],
    overrides: {
      waitForPullRequestAnalysis: async ({ signal }) => {
        await new Promise((resolve) => (signal.aborted ? resolve() : signal.addEventListener("abort", resolve, { once: true })));
        return { status: "cancelled", attempts: 2 };
      }
    }
  });
  const blocked = (await run(await tempDir(context), alwaysFailing)).output;
  assert.equal(blocked.outcome, "blocked");
  assert.equal(blocked.publish.fixRounds, 2);
  assert.equal(blocked.publish.reason, "GitHub Actions failed `tests` (Run npm test) on night-shift/sonar-pricing at 3333333 after 2 fix rounds");
  assert.equal(alwaysFailing.count("runTirion"), 3);
  assert.equal(alwaysFailing.count("mergePullRequest"), 0);
});

test("a fresh attempt removes the worktree a failed attempt left behind", async (context) => {
  const directory = await tempDir(context);
  const workDir = join(directory, "work");
  await mkdir(workDir);
  const fake = createFakeDeps();
  const result = (await run(join(directory, "attempt-2"), fake, { workDir, fresh: true })).output;
  assert.equal(result.outcome, "merged");
  assert.deepEqual(fake.names().slice(0, 2), ["closeWorkspace", "openWorkspace"]);
  assert.equal(fake.calls[0].args.dir, workDir);
});

test("rejects jobs outside sample-app/src, bad names and empty issue lists", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps();
  const base = { directory, job: "sonar-pricing", file, issues: targeted, model: model(), deps: fake.deps };
  await assert.rejects(runJanitorWorkflow({ ...base, file: "src/shift.mjs" }), /only fixes files under sample-app\/src/);
  await assert.rejects(runJanitorWorkflow({ ...base, job: "bad job" }), /Invalid flag name/);
  await assert.rejects(runJanitorWorkflow({ ...base, issues: [] }), /at least one issue/);
  assert.deepEqual(fake.calls, []);
});

test("matches targeted issues by key, then by rule and message", () => {
  const [a, b] = targeted;
  const other = { key: "Z", rule: "javascript:S1116", message: "Remove this extra semicolon.", file, line: 9 };
  assert.deepEqual(matchTargetedIssues(targeted, []), { fixed: targeted, remaining: [], other: [] });
  assert.deepEqual(matchTargetedIssues(targeted, [{ ...b }, other]), { fixed: [a], remaining: [b], other: [other] });
  assert.deepEqual(matchTargetedIssues(targeted, [{ ...a, key: "NEW", line: 1 }]), { fixed: [b], remaining: [a], other: [] });
  // One branch issue cannot keep two targeted issues open.
  const twin = { ...a, key: "AX-9", line: 50 };
  assert.deepEqual(matchTargetedIssues([a, twin], [{ ...a, key: "NEW" }]), { fixed: [twin], remaining: [a], other: [] });
});
