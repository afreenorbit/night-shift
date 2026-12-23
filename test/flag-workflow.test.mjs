import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { functionModel, scriptedModel } from "@future-agi/omega-core/testing";
import { runFlagWorkflow, SONAR_WAIT_MS } from "../src/flag-workflow.mjs";
import { createFakeDeps, failedChecks, failedGate, passedChecks, passedGate, sampleIssue } from "./helpers/fake-crew.mjs";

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
    "grepFlag", "openWorkspace", "runTirion", "checkScope", "runTests", "resumePublished", "commitAndPush",
    "findOrOpenPullRequest", "waitForPullRequestAnalysis", "waitForBranchChecks", "readPullRequestGate", "readPullRequestIssues",
    "getPullRequest", "readPullRequestGate", "readPullRequestIssues", "mergePullRequest", "updateLocalMain", "closeWorkspace"
  ]);
  const call = (name) => fake.calls.find((entry) => entry.name === name).args;
  assert.equal(call("openWorkspace").dir, join(directory, "work"));
  assert.deepEqual(call("resumePublished"), { dir: join(directory, "work"), flag: "rounding_v2" });
  assert.equal(call("runTirion").storePath, join(directory, "subagents.json"));
  assert.match(call("runTirion").task, /SCOUT BRIEF: pricing\.mjs keeps the on branch/);
  assert.match(call("runTirion").task, /- sample-app\/src\/pricing\.mjs/);
  assert.match(call("runTirion").task, /No inline code: no `node -e`/);
  assert.deepEqual(call("waitForPullRequestAnalysis"), { pullRequestNumber: 1, revision: "1".repeat(40), timeoutMs: SONAR_WAIT_MS });
  const opened = call("findOrOpenPullRequest");
  assert.equal(opened.head, "night-shift/rounding_v2");
  assert.equal(opened.base, "main");
  assert.equal(opened.title, "Retire feature flag rounding_v2");
  for (const part of [/SCOUT BRIEF: pricing\.mjs keeps the on branch/, /- `sample-app\/src\/pricing\.mjs`/, /tirion: completed done/, /Tirion session: sess_1/, /Opened by the Night Shift crew/]) {
    assert.match(opened.body, part);
  }
  const merge = call("mergePullRequest");
  assert.deepEqual([merge.number, merge.sha, merge.method, merge.title], [1, "1".repeat(40), "squash", "Retire feature flag rounding_v2 (#1)"]);
  assert.deepEqual(result.publish.pr, { number: 1, url: "https://github.com/afreenorbit/night-shift/pull/1" });
  assert.equal(result.merge.prUrl, result.publish.pr.url);
  assert.equal(fake.count("commentOnPullRequest"), 0);
  assert.deepEqual(call("waitForBranchChecks"), { branch: "night-shift/rounding_v2", sha: "1".repeat(40), timeoutMs: SONAR_WAIT_MS });
  assert.equal(result.publish.ci.status, "passed");
  assert.match(call("runTirion").task, /The whole repository's tests must pass, not only sample-app's: run `npm test` too\./);
  assert.deepEqual(call("readPullRequestIssues"), { pullRequestNumber: 1 });
  assert.match(model.requests[0].messages.at(-1).content, /sample-app\/src\/pricing\.mjs:3/);

  const lines = logs.map(({ role, message }) => `${role}: ${message}`);
  assert.ok(lines.includes("Tirion: removed `rounding_v2` in 1 file (round 1, sess_1)"), lines.join("\n"));
  assert.ok(lines.includes("Merger: merged `rounding_v2` into main as fffffff (PR #1: https://github.com/afreenorbit/night-shift/pull/1)"), lines.join("\n"));
  assert.ok(lines.some((line) => line.startsWith("SonarQube: waiting for the analysis of night-shift/rounding_v2")));
  assert.ok(lines.includes("Checks: scope ok, npm test passed (round 1)"), lines.join("\n"));
  assert.ok(lines.includes("Checks: GitHub Actions passed on night-shift/rounding_v2 at 1111111"), lines.join("\n"));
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
  assert.equal("declined" in result.build, false, "a change that stays in scope but is wrong is not a decline");
  assert.deepEqual(result.build.history[0].tirion.denials, [], "a Tirion result without denials is kept as none");
  assert.equal(result.build.history[0].tirion.answer, "");
  assert.equal(result.publish.status, "skipped");
  assert.equal(result.merge.status, "held");
  assert.equal(fake.count("runTirion"), 2);
  for (const name of ["commitAndPush", "findOrOpenPullRequest", "mergePullRequest", "commentOnPullRequest", "closeWorkspace"]) {
    assert.equal(fake.count(name), 0, name);
  }
});

test("a flag build where Tirion changed nothing says why it declined, and is never published", async (context) => {
  const directory = await tempDir(context);
  const logs = [];
  let runs = 0;
  const fake = createFakeDeps({
    scopes: [{ ok: false, changedFiles: [], problems: ["no files changed", "flag rounding_v2 still appears in sample-app/src/pricing.mjs"] }],
    overrides: {
      runTirion: async () => {
        runs += 1;
        return {
          status: "succeeded", exitCode: 0, sessionId: `sess_${runs}`, summary: "tirion: completed", durationMs: 4, restarted: false,
          denials: [], answer: `I made no change.\n${"x".repeat(600)}\n\nLater paragraph.`
        };
      }
    }
  });
  const outcome = await runFlagWorkflow({
    directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps,
    log: (role, message) => { logs.push(`${role}: ${message}`); }
  });
  const result = outcome.output;
  assert.equal(result.outcome, "failed");
  assert.equal(result.build.status, "failed");
  assert.equal(runs, 2);
  assert.match(result.build.declined, /^Tirion explained: I made no change\. x{200,}…$/);
  assert.ok(result.build.declined.length <= "Tirion explained: ".length + 300);
  assert.doesNotMatch(result.build.declined, /permission rules/);
  assert.equal(result.build.history[0].tirion.answer.length > 600, true);
  assert.equal(result.publish.status, "skipped");
  assert.equal(fake.count("commitAndPush"), 0);
  assert.ok(logs.some((line) => line.includes("could not produce a clean change for `rounding_v2` in 2 rounds: Tirion explained: I made no change.")), logs.join("\n"));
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
  assert.equal(fake.count("mergePullRequest"), 0, "nothing reaches main on a failed gate");
  assert.equal(fake.count("closePullRequest"), 0, "a held pull request stays open");
  assert.equal(fake.count("commentOnPullRequest"), 1, "the reason is posted once");
  assert.match(fake.calls.find(({ name }) => name === "commentOnPullRequest").args.body, /pull request gate is failed/);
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
  assert.equal(fake.count("mergePullRequest"), 1);
});

/** commitAndPush of the fake deps, also recording each push's repairBase in `pushes`. */
function recordPushes(fake) {
  const pushes = [];
  const publish = fake.deps.commitAndPush;
  fake.deps.commitAndPush = async (args) => {
    pushes.push({ message: args.message, repairBase: args.repairBase });
    return publish(args);
  };
  return pushes;
}

test("a restart inside a repair round takes the pushed commit, drops the half repair and allows only the rounds left", async (context) => {
  const directory = await tempDir(context);
  const pushed = "a".repeat(40);
  const fake = createFakeDeps({
    gates: [failedGate], issues: [[sampleIssue]],
    resumed: [{ published: true, sha: pushed, repairs: 1, discarded: ["sample-app/src/half.mjs"] }]
  });
  const pushes = recordPushes(fake);
  const logs = [];
  const outcome = await runFlagWorkflow({
    directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps,
    log: (role, message) => { logs.push(`${role}: ${message}`); }
  });
  const result = outcome.output;
  assert.deepEqual(pushes, [{ message: "Fix SonarQube findings for rounding_v2 (round 2)", repairBase: pushed }],
    "nothing is pushed before the checks of the pushed commit are read");
  assert.equal(fake.names().indexOf("resumePublished") < fake.names().indexOf("findOrOpenPullRequest"), true);
  assert.equal(fake.calls.find(({ name }) => name === "waitForPullRequestAnalysis").args.revision, pushed);
  assert.ok(logs.includes("Supervisor: restarted during publishing: night-shift/rounding_v2 was already pushed at aaaaaaa, " +
    "1 repair round used; dropped the unfinished repair in sample-app/src/half.mjs"), logs.join("\n"));
  assert.ok(logs.includes("Supervisor: SonarQube fix round 2 of 2: sending 1 issue to Tirion"), logs.join("\n"));
  assert.ok(!logs.some((line) => line.includes("fix round 1 of 2")), "the round used before the restart is not run again");
  assert.equal(fake.count("runTirion"), 2, "the build and one repair round");
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.status, "failed");
  assert.equal(result.publish.fixRounds, 2);
  assert.match(result.publish.reason, /after 2 SonarQube fix rounds$/);
  assert.equal(result.merge.status, "held");
  assert.equal(fake.count("mergePullRequest"), 0);
});

test("a failure to check what was already pushed stops the flag before anything is pushed", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({
    overrides: { resumePublished: async () => { throw new Error("git fetch failed: no route to origin"); } }
  });
  const logs = [];
  const outcome = await runFlagWorkflow({
    directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps,
    log: (role, message) => { logs.push(`${role}: ${message}`); }
  });
  const result = outcome.output;
  const reason = "could not check whether night-shift/rounding_v2 was already pushed: git fetch failed: no route to origin";
  assert.equal(result.publish.status, "failed");
  assert.equal(result.publish.reason, reason);
  assert.equal(result.publish.sha, null);
  assert.ok(logs.includes(`Supervisor: ${reason}`), logs.join("\n"));
  assert.equal(result.outcome, "blocked");
  assert.equal(result.merge.status, "held");
  for (const name of ["commitAndPush", "findOrOpenPullRequest", "mergePullRequest"]) assert.equal(fake.count(name), 0, name);
});

test("no SonarQube analysis within 25 minutes blocks the flag", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({ analysis: { status: "timed_out", attempts: 50 } });
  const outcome = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
  const result = outcome.output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.status, "timed_out");
  assert.match(result.merge.reason, /within 25 minutes/);
  assert.equal(fake.count("readPullRequestGate"), 0);
  assert.equal(fake.count("mergePullRequest"), 0);
});

/**
 * A SonarQube that has no analysis while CI is failing: the first `pending` waits end only when the crew stops
 * waiting (its signal aborts); later waits find the analysis at once.
 */
function sonarBlockedByCi(pending = 1) {
  const seen = [];
  return {
    seen,
    waitForPullRequestAnalysis: async ({ revision, signal }) => {
      seen.push(revision);
      if (seen.length > pending) return { status: "analysed", attempts: 1 };
      assert.ok(signal, "the SonarQube wait can be stopped");
      await new Promise((resolve) => (signal.aborted ? resolve() : signal.addEventListener("abort", resolve, { once: true })));
      return { status: "cancelled", attempts: 3 };
    }
  };
}

test("GitHub Actions failing first stops the SonarQube wait and gets a fix round with the failed steps and npm test output", async (context) => {
  const directory = await tempDir(context);
  const sonar = sonarBlockedByCi();
  const fake = createFakeDeps({ ci: [failedChecks, passedChecks], overrides: { waitForPullRequestAnalysis: sonar.waitForPullRequestAnalysis } });
  const logs = [];
  const outcome = await runFlagWorkflow({
    directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps,
    log: (role, message, data) => { logs.push({ role, message, data }); }
  });
  const result = outcome.output;
  assert.equal(result.outcome, "merged", JSON.stringify(result.publish));
  assert.equal(result.publish.status, "passed");
  assert.equal(result.publish.fixRounds, 1);
  assert.equal(result.publish.sha, "2".repeat(40));
  assert.deepEqual(result.publish.ci, { status: "passed", failedJobs: [], url: passedChecks.url });
  const [first, second] = result.publish.history;
  assert.equal(first.analysis.status, "cancelled");
  assert.equal(first.gate, null);
  assert.deepEqual(first.ci, { status: "failed", failedJobs: [{ job: "tests", step: "Run npm test" }], url: failedChecks.url });
  assert.equal(first.fix.kind, "ci");
  assert.equal(first.localTests.ok, true);
  assert.equal(second.gate, "passed");
  assert.deepEqual(sonar.seen, ["1".repeat(40), "2".repeat(40)]);

  assert.equal(fake.count("readPullRequestGate"), 2, "no gate is read for the commit CI failed on (one read at merge time)");
  assert.equal(fake.count("commitAndPush"), 2);
  assert.equal(fake.count("runTests"), 3, "the build checks, the npm test run for Tirion, and the fix round's checks");
  const fixTask = fake.calls.filter(({ name }) => name === "runTirion")[1].args.task;
  assert.match(fixTask, /## Previous attempt failed/);
  assert.match(fixTask, /GitHub Actions failed `tests` \(Run npm test\) on night-shift\/rounding_v2 at 1111111\. Run: https:\/\/github\.com\/afreenorbit\/night-shift\/actions\/runs\/2/);
  assert.match(fixTask, /npm test passes in the worktree[\s\S]*pass 9/);
  assert.equal(fake.calls.filter(({ name }) => name === "commitAndPush")[1].args.message, "Fix GitHub Actions failures for rounding_v2 (round 1)");

  const lines = logs.map(({ role, message }) => `${role}: ${message}`);
  assert.ok(lines.includes("Checks: GitHub Actions failed `tests` (Run npm test) on night-shift/rounding_v2 at 1111111"), lines.join("\n"));
  assert.ok(lines.includes("SonarQube: stopped waiting for the analysis of night-shift/rounding_v2 at 1111111 in PR #1: GitHub Actions failed"), lines.join("\n"));
  assert.ok(lines.includes("Supervisor: GitHub Actions fix round 1 of 2: sending `tests` (Run npm test) and the npm test output to Tirion"), lines.join("\n"));
  assert.ok(lines.includes("Checks: GitHub Actions passed on night-shift/rounding_v2 at 2222222"), lines.join("\n"));
  assert.ok(!lines.some((line) => line.includes("no analysis of")), "a CI failure is not reported as a SonarQube timeout");
  const failedLine = logs.find(({ message }) => message.startsWith("GitHub Actions failed"));
  assert.equal(failedLine.data.ok, false);
  assert.equal(failedLine.data.url, failedChecks.url);
});

test("GitHub Actions and SonarQube fix rounds count against the same two rounds", async (context) => {
  const directory = await tempDir(context);
  const sonar = sonarBlockedByCi(3);
  const fake = createFakeDeps({ ci: [failedChecks], overrides: { waitForPullRequestAnalysis: sonar.waitForPullRequestAnalysis } });
  const result = (await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps })).output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.status, "failed");
  assert.equal(result.publish.fixRounds, 2);
  assert.equal(result.publish.reason, "GitHub Actions failed `tests` (Run npm test) on night-shift/rounding_v2 at 3333333 after 2 fix rounds");
  assert.equal(result.merge.status, "held");
  assert.equal(result.merge.reason, result.publish.reason);
  assert.equal(fake.count("runTirion"), 3);
  assert.equal(fake.count("commitAndPush"), 3);
  assert.equal(fake.count("readPullRequestGate"), 0);
  assert.equal(fake.count("mergePullRequest"), 0);

  const mixedDir = await tempDir(context);
  const mixed = createFakeDeps({
    ci: [failedChecks, passedChecks], gates: [failedGate], issues: [[sampleIssue]],
    overrides: { waitForPullRequestAnalysis: sonarBlockedByCi(1).waitForPullRequestAnalysis }
  });
  const blocked = (await runFlagWorkflow({ directory: mixedDir, flag: "rounding_v2", keep: true, model: crewModel(), deps: mixed.deps })).output;
  assert.equal(blocked.outcome, "blocked");
  assert.equal(blocked.publish.fixRounds, 2);
  assert.deepEqual(blocked.publish.history.map((entry) => entry.fix?.kind ?? null), ["ci", "sonar", null]);
  assert.match(blocked.publish.reason, /after 2 SonarQube fix rounds/);
  assert.equal(mixed.count("runTirion"), 3);
});

test("a GitHub Actions failure only in the SonarQube scan is the gate's verdict, read from SonarQube", async (context) => {
  const directory = await tempDir(context);
  const gateJob = { status: "failed", failedJobs: [{ job: "sonar", step: "Scan and wait for the quality gate" }], url: failedChecks.url };
  const fake = createFakeDeps({
    ci: [gateJob, passedChecks], gates: [failedGate, passedGate], issues: [[sampleIssue], []],
    overrides: {
      waitForPullRequestAnalysis: async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return { status: "analysed", attempts: 1 };
      }
    }
  });
  const result = (await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps })).output;
  assert.equal(result.outcome, "merged");
  assert.equal(result.publish.fixRounds, 1);
  assert.equal(result.publish.history[0].ci.sonarGateOnly, true);
  assert.equal(result.publish.history[0].gate, "failed");
  assert.equal(result.publish.history[0].fix.kind, "sonar");
  assert.match(fake.calls.filter(({ name }) => name === "runTirion")[1].args.task, /## SonarQube issues to fix/);
});

test("the merge step re-reads the gate and holds when it no longer passes", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({ gates: [passedGate, failedGate] });
  const outcome = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
  assert.equal(outcome.output.outcome, "blocked");
  assert.equal(outcome.output.merge.status, "held");
  assert.equal(outcome.output.merge.gateRecheck, "failed");
  assert.equal(fake.count("mergePullRequest"), 0);
  assert.equal(fake.count("commentOnPullRequest"), 1);
});

test("a passed gate is not merged unless GitHub Actions passed too", async (context) => {
  const pending = { status: "timed_out", failedJobs: [], url: null };
  const fake = createFakeDeps({ ci: [pending] });
  const result = (await runFlagWorkflow({ directory: await tempDir(context), flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps })).output;
  assert.equal(result.outcome, "blocked");
  assert.match(result.merge.reason, /GitHub Actions did not pass on night-shift\/rounding_v2 at 1111111 \(timed_out\)/);
  assert.equal(fake.count("mergePullRequest"), 0);
  assert.equal(fake.count("commentOnPullRequest"), 1);
});

test("an analysis of an unnamed commit counts only once GitHub Actions finished its scan", async (context) => {
  const analysis = { status: "analysed", attempts: 1, revisionVerified: false };
  const unfinished = createFakeDeps({ analysis, ci: [{ status: "timed_out", failedJobs: [], url: null }] });
  const held = (await runFlagWorkflow({ directory: await tempDir(context), flag: "rounding_v2", keep: true, model: crewModel(), deps: unfinished.deps })).output;
  assert.equal(held.outcome, "blocked");
  assert.match(held.merge.reason, /could not tell whether SonarQube had analysed 1111111/);
  assert.equal(unfinished.count("readPullRequestGate"), 0);

  const finished = createFakeDeps({ analysis });
  const merged = (await runFlagWorkflow({ directory: await tempDir(context), flag: "rounding_v2", keep: true, model: crewModel(), deps: finished.deps })).output;
  assert.equal(merged.outcome, "merged");
});

test("a refused merge holds the pull request, and a merge GitHub already did is not repeated", async (context) => {
  const moved = Object.assign(new Error("GitHub returned HTTP 409"), { status: 409 });
  const refused = createFakeDeps({ overrides: { mergePullRequest: async () => { throw moved; } } });
  const held = (await runFlagWorkflow({ directory: await tempDir(context), flag: "rounding_v2", keep: true, model: crewModel(), deps: refused.deps })).output;
  assert.equal(held.outcome, "blocked");
  assert.equal(held.merge.refused, true);
  assert.match(held.merge.reason, /HTTP 409 \(the branch moved since it was checked\)/);
  assert.equal(refused.count("commentOnPullRequest"), 1);
  assert.equal(refused.count("updateLocalMain"), 0);

  const done = createFakeDeps({
    overrides: {
      getPullRequest: async () => ({ merged: true, headSha: "1".repeat(40), mergeCommitSha: "e".repeat(40) })
    }
  });
  const result = (await runFlagWorkflow({ directory: await tempDir(context), flag: "rounding_v2", keep: true, model: crewModel(), deps: done.deps })).output;
  assert.equal(result.outcome, "merged");
  assert.equal(result.merge.sha, "e".repeat(40));
  assert.equal(done.count("mergePullRequest"), 0);
  assert.equal(done.count("updateLocalMain"), 1);
});

test("a pull request that cannot be opened fails the flag with the reason", async (context) => {
  const fake = createFakeDeps({ overrides: { findOrOpenPullRequest: async () => { throw new Error("GitHub returned HTTP 422"); } } });
  const result = (await runFlagWorkflow({ directory: await tempDir(context), flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps })).output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.pr, null);
  assert.match(result.merge.reason, /could not open the pull request for night-shift\/rounding_v2: GitHub returned HTTP 422/);
  assert.equal(fake.count("waitForPullRequestAnalysis"), 0);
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

for (const kind of ["sonar", "ci"]) {
  test(kind + " repair changing tests leaves the original PR blocked for review", async (context) => {
    const directory = await tempDir(context);
    const fake = createFakeDeps(kind === "sonar" ? { gates: [failedGate], issues: [[sampleIssue]] } :
      { ci: [failedChecks], overrides: { waitForPullRequestAnalysis: sonarBlockedByCi().waitForPullRequestAnalysis } });
    const publish = fake.deps.commitAndPush;
    fake.deps.commitAndPush = async (args) => {
      if (args.repairBase === undefined) return publish(args);
      assert.equal(args.repairBase, "1".repeat(40));
      throw Object.assign(new Error("Human review required: repair changed tests"), { code: "REPAIR_CHANGED_TESTS" });
    };
    const { output } = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
    assert.equal(output.outcome, "blocked");
    assert.match(output.publish.reason, /Human review required/);
    assert.equal(fake.count("commitAndPush"), 1);
    assert.equal(fake.count("mergePullRequest"), 0);
  });
}

test("a repair push to a branch somebody else moved is held for a person", async (context) => {
  const directory = await tempDir(context);
  const fake = createFakeDeps({ gates: [failedGate], issues: [[sampleIssue]] });
  const publish = fake.deps.commitAndPush;
  const moved = "Human review required: night-shift/rounding_v2 on origin is at 2222222, not at 1111111 that Night Shift pushed last";
  fake.deps.commitAndPush = async (args) => {
    if (args.repairBase === undefined) return publish(args);
    throw Object.assign(new Error(moved), { code: "BRANCH_MOVED" });
  };
  const { output } = await runFlagWorkflow({ directory, flag: "rounding_v2", keep: true, model: crewModel(), deps: fake.deps });
  assert.equal(output.outcome, "blocked");
  assert.equal(output.publish.reason, moved);
  assert.equal(output.publish.history.at(-1).fix.hold, moved);
  assert.equal(fake.count("commitAndPush"), 1);
  assert.equal(fake.count("mergePullRequest"), 0);
});
