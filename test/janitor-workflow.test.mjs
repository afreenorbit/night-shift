import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { functionModel } from "@future-agi/omega-core/testing";
import { declinedReason, SONAR_WAIT_MS } from "../src/crew-kit.mjs";
import { matchTargetedIssues, runJanitorWorkflow } from "../src/janitor-workflow.mjs";
import { createFakeDeps, failedChecks, failedGate, mainIssues, passedChecks, passedGate } from "./helpers/fake-crew.mjs";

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
    "openWorkspace", "runTirion", "checkJanitorScope", "runTests", "resumePublished", "commitAndPush",
    "findOrOpenPullRequest", "waitForPullRequestAnalysis", "waitForBranchChecks", "readPullRequestGate", "readPullRequestIssues",
    "getPullRequest", "readPullRequestGate", "readPullRequestIssues", "mergePullRequest", "updateLocalMain", "closeWorkspace"
  ]);
  const call = (name) => fake.calls.find((entry) => entry.name === name).args;
  assert.deepEqual(call("openWorkspace"), { dir: join(directory, "work"), flag: "sonar-pricing" });
  assert.deepEqual(call("resumePublished"), { dir: join(directory, "work"), flag: "sonar-pricing" });
  assert.deepEqual(call("checkJanitorScope"), { dir: join(directory, "work"), file, job: "sonar-pricing" });
  assert.ok(fake.calls.filter(({ name }) => name === "checkJanitorScope").every(({ args }) => args.job === "sonar-pricing"));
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

test("a targeted issue still open on the branch, even under a new key, gets a SonarQube repair round", async (context) => {
  const reKeyed = { ...targeted[0], key: "BRANCH-9", line: 40 };
  const fake = createFakeDeps({ issues: [[reKeyed], []] });
  const result = (await run(await tempDir(context), fake)).output;
  assert.equal(result.outcome, "merged");
  assert.equal(result.publish.fixRounds, 1);
  assert.deepEqual(result.publish.history.map((entry) => entry.fix?.kind ?? null), ["sonar", null]);
  assert.deepEqual(result.publish.history[0].issueRules, ["javascript:S1488"]);
  assert.equal(result.publish.history[0].issues, 1);
  const fixTask = fake.calls.filter(({ name }) => name === "runTirion")[1].args.task;
  assert.match(fixTask, /- sample-app\/src\/pricing\.mjs:38 \[MINOR\] javascript:S1488:/);
  assert.doesNotMatch(fixTask, /javascript:S1135/, "only the issue still open is sent");
  assert.match(fixTask, /Repair round: leave the test directory unchanged\. If tests must change, explain why for human review\.$/);
  assert.deepEqual(result.fixedIssues, targeted);
});

test("a targeted issue still open after two repair rounds blocks the job", async (context) => {
  const directory = await tempDir(context);
  const reKeyed = { ...targeted[0], key: "BRANCH-9", line: 40 };
  const fake = createFakeDeps({ issues: [[reKeyed]] });
  const result = (await run(directory, fake)).output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.status, "failed");
  assert.equal(result.publish.fixRounds, 2);
  assert.deepEqual(result.publish.fixedIssues, [targeted[1]]);
  assert.deepEqual(result.publish.remainingIssues, [targeted[0]]);
  assert.match(result.publish.reason, /^1 of the 2 targeted issues is still open on night-shift\/sonar-pricing after 2 SonarQube fix rounds$/);
  assert.equal(fake.count("runTirion"), 3);
  assert.equal(result.merge.status, "held");
  assert.deepEqual(result.fixedIssues, [], "nothing counts as fixed until it reaches main");
  assert.deepEqual(result.remainingIssues, targeted);
  assert.equal(fake.count("mergePullRequest"), 0);
  assert.equal(fake.count("commentOnPullRequest"), 1);
  assert.equal(fake.count("closeWorkspace"), 0);
});

test("any other issue on the pull request blocks the job once the repair rounds are used up", async (context) => {
  const other = { key: "N-1", rule: "javascript:S1481", message: "Remove unused variable", file: "sample-app/test/pricing.test.mjs", line: 2 };
  const fake = createFakeDeps({ issues: [[other]] });
  const result = (await run(await tempDir(context), fake)).output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.reason, "the pull request has 1 other open SonarQube issue after 2 SonarQube fix rounds");
  assert.deepEqual(result.publish.otherIssues, [other]);
  assert.equal(fake.count("mergePullRequest"), 0);
  // No issue is left in the file: the original issues go to Tirion, the other file's issue as a failure.
  const fixTask = fake.calls.filter(({ name }) => name === "runTirion")[1].args.task;
  assert.match(fixTask, /- sample-app\/src\/pricing\.mjs:38 \[MINOR\] javascript:S1488:/);
  assert.match(fixTask, /- sample-app\/src\/pricing\.mjs:4 \[INFO\] javascript:S1135:/);
  assert.match(fixTask, /## Previous attempt failed[\s\S]*SonarQube issue on the pull request in sample-app\/test\/pricing\.test\.mjs:2 javascript:S1481: Remove unused variable/);
});

test("a cleanup rejected by SonarQube is repaired in a fix round and merged", async (context) => {
  const fake = createFakeDeps({ gates: [failedGate, passedGate] });
  const logs = [];
  const result = (await run(await tempDir(context), fake, { log: (role, message) => { logs.push(`${role}: ${message}`); } })).output;
  assert.equal(result.outcome, "merged");
  assert.equal(result.publish.status, "passed");
  assert.equal(result.publish.fixRounds, 1);
  assert.equal(result.publish.sha, "2".repeat(40));
  assert.deepEqual(result.publish.history.map((entry) => entry.gate), ["failed", "passed"]);
  assert.equal(result.publish.history[0].fix.kind, "sonar");
  assert.deepEqual(result.publish.tirionSessions, ["sess_2"]);
  assert.deepEqual(result.fixedIssues, targeted);
  assert.equal(fake.count("mergePullRequest"), 1);
  assert.deepEqual(fake.calls.filter(({ name }) => name === "commitAndPush").map(({ args }) => args.message), [
    "SonarQube janitor: fix 2 issues in sample-app/src/pricing.mjs",
    "SonarQube janitor: fix SonarQube findings in sample-app/src/pricing.mjs (round 1)"
  ]);
  const fixTask = fake.calls.filter(({ name }) => name === "runTirion")[1].args.task;
  assert.match(fixTask, /Fix the open SonarQube issues listed below in `sample-app\/src\/pricing\.mjs`/);
  assert.match(fixTask, /SonarQube quality gate condition new_coverage is 61\.0 \(threshold 80\)/);
  assert.match(fixTask, /Repair round: leave the test directory unchanged/);
  assert.ok(logs.includes("Supervisor: SonarQube fix round 1 of 2: sending 0 issues to Tirion"), logs.join("\n"));
  assert.ok(logs.some((line) => /^SonarQube: pull request gate passed, 2 of 2 targeted issues gone on night-shift\/sonar-pricing at 2222222 \(1 fix round\)/.test(line)), logs.join("\n"));
});

test("a cleanup still rejected after two SonarQube fix rounds is blocked and not merged", async (context) => {
  const other = { key: "N-1", rule: "javascript:S1481", message: "Remove unused variable", file, line: 2 };
  const fake = createFakeDeps({ gates: [failedGate], issues: [[other]] });
  const logs = [];
  const result = (await run(await tempDir(context), fake, { log: (role, message) => { logs.push(`${role}: ${message}`); } })).output;
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.fixRounds, 2);
  assert.equal(result.publish.sha, "3".repeat(40));
  assert.equal(result.publish.reason, "the pull request gate is failed and the pull request has 1 other open SonarQube issue after 2 SonarQube fix rounds");
  assert.deepEqual(result.publish.history.map((entry) => entry.fix?.kind ?? null), ["sonar", "sonar", null]);
  assert.deepEqual(result.publish.history[0].issueRules, ["javascript:S1481"]);
  assert.equal(result.merge.status, "held");
  assert.equal(fake.count("runTirion"), 3);
  assert.equal(fake.count("mergePullRequest"), 0);
  assert.deepEqual(result.fixedIssues, []);
  assert.ok(logs.includes("Supervisor: SonarQube fix round 2 of 2: sending 1 issue to Tirion"), logs.join("\n"));
  // The other issue is in the file: it is the issue Tirion fixes.
  const fixTask = fake.calls.filter(({ name }) => name === "runTirion")[1].args.task;
  assert.match(fixTask, /- sample-app\/src\/pricing\.mjs:2 \[\w+\] javascript:S1481: Remove unused variable/);
  assert.doesNotMatch(fixTask, /javascript:S1488/);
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

test("a janitor job restarted inside a repair round takes the pushed commit, drops the half repair and allows only the rounds left", async (context) => {
  const pushed = "a".repeat(40);
  const fake = createFakeDeps({
    gates: [failedGate],
    resumed: [{ published: true, sha: pushed, repairs: 1, discarded: ["sample-app/src/half.mjs"] }]
  });
  const pushes = recordPushes(fake);
  const logs = [];
  const result = (await run(await tempDir(context), fake, { log: (role, message) => { logs.push(`${role}: ${message}`); } })).output;
  assert.deepEqual(pushes, [{ message: "SonarQube janitor: fix SonarQube findings in sample-app/src/pricing.mjs (round 2)", repairBase: pushed }],
    "nothing is pushed before the checks of the pushed commit are read");
  assert.equal(fake.calls.find(({ name }) => name === "waitForPullRequestAnalysis").args.revision, pushed);
  assert.ok(logs.includes("Supervisor: restarted during publishing: night-shift/sonar-pricing was already pushed at aaaaaaa, " +
    "1 repair round used; dropped the unfinished repair in sample-app/src/half.mjs"), logs.join("\n"));
  assert.ok(logs.includes("Supervisor: SonarQube fix round 2 of 2: sending 0 issues to Tirion"), logs.join("\n"));
  assert.ok(!logs.some((line) => line.includes("fix round 1 of 2")), "the round used before the restart is not run again");
  assert.equal(fake.count("runTirion"), 2, "the build and one repair round");
  assert.equal(result.outcome, "blocked");
  assert.equal(result.publish.status, "failed");
  assert.equal(result.publish.fixRounds, 2);
  assert.equal(result.publish.reason, "the pull request gate is failed after 2 SonarQube fix rounds");
  assert.equal(result.merge.status, "held");
  assert.equal(fake.count("mergePullRequest"), 0);
});

test("a failure to check what was already pushed stops the janitor job before anything is pushed", async (context) => {
  const fake = createFakeDeps({
    overrides: { resumePublished: async () => { throw new Error("git fetch failed: no route to origin"); } }
  });
  const logs = [];
  const result = (await run(await tempDir(context), fake, { log: (role, message) => { logs.push(`${role}: ${message}`); } })).output;
  const reason = "could not check whether night-shift/sonar-pricing was already pushed: git fetch failed: no route to origin";
  assert.equal(result.publish.status, "failed");
  assert.equal(result.publish.reason, reason);
  assert.equal(result.publish.sha, null);
  assert.ok(logs.includes(`Supervisor: ${reason}`), logs.join("\n"));
  assert.equal(result.outcome, "blocked");
  assert.equal(result.merge.status, "held");
  for (const name of ["commitAndPush", "findOrOpenPullRequest", "mergePullRequest"]) assert.equal(fake.count(name), 0, name);
});

test("a pending gate finishes at once, without a repair round", async (context) => {
  const fake = createFakeDeps({ gates: [{ status: "pending", failedConditions: [] }] });
  const result = (await run(await tempDir(context), fake)).output;
  assert.equal(result.outcome, "blocked");
  assert.match(result.publish.reason, /^SonarQube analysed 1111111 but gave no gate verdict$/);
  assert.equal(result.publish.fixRounds, 0);
  assert.equal(fake.count("runTirion"), 1);
});

for (const kind of ["sonar", "ci"]) {
  test(`a janitor ${kind} repair that changes tests is held for a person`, async (context) => {
    const blocked = async ({ signal }) => {
      await new Promise((resolve) => (signal.aborted ? resolve() : signal.addEventListener("abort", resolve, { once: true })));
      return { status: "cancelled", attempts: 2 };
    };
    const fake = createFakeDeps(kind === "sonar" ? { gates: [failedGate] } : { ci: [failedChecks], overrides: { waitForPullRequestAnalysis: blocked } });
    const publish = fake.deps.commitAndPush;
    fake.deps.commitAndPush = async (args) => {
      if (args.repairBase === undefined) return publish(args);
      assert.equal(args.repairBase, "1".repeat(40));
      throw Object.assign(new Error("Human review required: repair changed tests"), { code: "REPAIR_CHANGED_TESTS" });
    };
    const logs = [];
    const result = (await run(await tempDir(context), fake, { log: (role, message) => { logs.push(`${role}: ${message}`); } })).output;
    assert.equal(result.outcome, "blocked");
    assert.equal(result.publish.reason, "Human review required: repair changed tests");
    assert.equal(result.publish.history[0].fix.kind, kind);
    assert.equal(result.publish.history[0].fix.hold, "Human review required: repair changed tests");
    assert.ok(logs.includes("Supervisor: Human review required: repair changed tests"), logs.join("\n"));
    assert.equal(fake.count("commitAndPush"), 1);
    assert.equal(fake.count("mergePullRequest"), 0);
  });
}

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

const noChange = { ok: false, changedFiles: [], problems: ["no files changed"] };
const deniedReason = "Editing this protected content needs approval for this exact edit and its destinations.";
const declinedAnswer = "I made no change. The S6706 issue can't be fixed within the rules you set, so `app/resources/localhost-ssl/localhost.key` is still in place.\n\n- **Why deleting it breaks the app:** `app.js` loads that file.";

function tirionSaying(extra, counter = { runs: 0 }) {
  let sessions = 0;
  return async () => {
    sessions += 1;
    counter.runs += 1;
    return { status: "failed", exitCode: 1, sessionId: `sess_${sessions}`, summary: "tirion: cancelled after 22s", durationMs: 4, restarted: false, ...extra };
  };
}

test("a build with no file changed says why Tirion declined, and is still never published", async (context) => {
  const denied = { denials: [{ tool: "apply_patch", reason: deniedReason }], answer: declinedAnswer };
  const logs = [];
  const counter = { runs: 0 };
  const fake = createFakeDeps({ janitorScopes: [noChange], overrides: { runTirion: tirionSaying(denied, counter) } });
  const result = (await run(await tempDir(context), fake, { log: (role, message) => { logs.push(`${role}: ${message}`); } })).output;
  assert.equal(result.outcome, "failed");
  assert.equal(result.build.status, "failed");
  assert.deepEqual(result.build.problems, ["no files changed"]);
  assert.equal(result.build.declined,
    `Tirion's permission rules denied the edit: ${deniedReason.replace(/\.$/, "")}. ` +
    "Tirion explained: I made no change. The S6706 issue can't be fixed within the rules you set, so `app/resources/localhost-ssl/localhost.key` is still in place");
  assert.deepEqual(result.build.history[0].tirion.denials, denied.denials);
  assert.equal(result.build.history[0].tirion.answer, declinedAnswer);
  assert.equal(counter.runs, 2, "the second attempt still happens");
  assert.equal(fake.count("commitAndPush"), 0);
  assert.equal(fake.count("mergePullRequest"), 0);
  const line = logs.find((entry) => entry.includes("could not produce a clean change"));
  assert.match(line, /could not produce a clean change for `sample-app\/src\/pricing\.mjs` in 2 rounds: Tirion's permission rules denied the edit/);
});

test("a decline is an answer alone, a denial alone, or nothing; other failures are never one", async (context) => {
  const answerOnly = (await run(await tempDir(context), createFakeDeps({
    janitorScopes: [noChange], overrides: { runTirion: tirionSaying({ status: "succeeded", exitCode: 0, answer: "Nothing to do here.\nreally\n\nSecond paragraph." }) }
  }))).output;
  assert.equal(answerOnly.build.declined, "Tirion explained: Nothing to do here. really");

  const denialOnly = (await run(await tempDir(context), createFakeDeps({
    janitorScopes: [noChange], overrides: { runTirion: tirionSaying({ denials: [{ tool: "write_file", reason: "nope" }] }) }
  }))).output;
  assert.equal(denialOnly.build.declined, "Tirion's permission rules denied the edit: nope");

  // A denied search is not a denied edit; an old record has neither field.
  for (const extra of [{ denials: [{ tool: "grep", reason: "no" }] }, {}]) {
    const none = (await run(await tempDir(context), createFakeDeps({ janitorScopes: [noChange], overrides: { runTirion: tirionSaying(extra) } }))).output;
    assert.equal(none.build.status, "failed");
    assert.equal("declined" in none.build, false);
  }

  const long = "word ".repeat(200);
  const capped = (await run(await tempDir(context), createFakeDeps({
    janitorScopes: [noChange], overrides: { runTirion: tirionSaying({ answer: long }) }
  }))).output;
  assert.ok(capped.build.declined.length <= "Tirion explained: ".length + 300);

  const outside = (await run(await tempDir(context), createFakeDeps({
    janitorScopes: [{ ok: false, changedFiles: [file, "sample-app/src/cart.mjs"], problems: ["changed files other than x"] }],
    overrides: { runTirion: tirionSaying({ denials: [{ tool: "apply_patch", reason: deniedReason }], answer: "Explained." }) }
  }))).output;
  assert.equal("declined" in outside.build, false, "a scope problem is not a decline");

  const redTests = (await run(await tempDir(context), createFakeDeps({
    janitorScopes: [noChange], tests: [{ ok: false, output: "not ok 1" }],
    overrides: { runTirion: tirionSaying({ answer: "Explained." }) }
  }))).output;
  assert.equal("declined" in redTests.build, false, "a failed test run is not a decline");

  const changedInOne = (await run(await tempDir(context), createFakeDeps({
    janitorScopes: [noChange, { ok: false, changedFiles: [file], problems: ["flag x still appears"] }],
    overrides: { runTirion: tirionSaying({ answer: "Explained." }) }
  }))).output;
  assert.equal("declined" in changedInOne.build, false, "a round that changed a file is not a decline");
});

test("a decline drops every trailing full stop of Tirion's text, and only those", () => {
  const decline = (extra) => declinedReason([{ scope: { changedFiles: [], problems: ["no files changed"] }, tirion: extra }]);
  const denied = (reason) => decline({ denials: [{ tool: "apply_patch", reason }] });
  const prefix = "Tirion's permission rules denied the edit: ";
  assert.equal(denied("nope"), `${prefix}nope`);
  assert.equal(denied("nope."), `${prefix}nope`);
  assert.equal(denied("nope..."), `${prefix}nope`);
  assert.equal(denied("no. pe.."), `${prefix}no. pe`);
  assert.equal(denied("."), prefix);
  assert.equal(denied("...."), prefix);
  assert.equal(denied("nope. \n"), `${prefix}nope`);
  assert.equal(denied("a".repeat(20_000) + ".".repeat(20_000)).length > prefix.length, true, "a long run of stops is cut and still fast");
  assert.equal(decline({ answer: "Done.." }), "Tirion explained: Done");
  assert.equal(decline({ answer: "..." }), "Tirion explained: ");
  assert.equal(decline({ answer: "" }), null);
  assert.equal(decline({ answer: "x".repeat(400) }).endsWith("…"), true, "a cut line keeps its ellipsis");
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
  assert.equal(unreadable.count("runTirion"), 1, "unreadable issues get no repair round");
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

  // GitHub Actions and SonarQube fix rounds count against the same two rounds.
  waits = 0;
  const mixed = createFakeDeps({ ci: [failedChecks, passedChecks], gates: [failedGate], overrides: { waitForPullRequestAnalysis: blockedThenAnalysed } });
  const shared = (await run(await tempDir(context), mixed)).output;
  assert.equal(shared.outcome, "blocked");
  assert.equal(shared.publish.fixRounds, 2);
  assert.deepEqual(shared.publish.history.map((entry) => entry.fix?.kind ?? null), ["ci", "sonar", null]);
  assert.equal(shared.publish.reason, "the pull request gate is failed after 2 SonarQube fix rounds");
  assert.equal(mixed.count("runTirion"), 3);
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
