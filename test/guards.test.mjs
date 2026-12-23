// The guards between a passing change and main: the behaviour guard (main's own tests on the change), the
// conservative review rules, the fresh-base check with its bounded refresh, and the merge step's decisions.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { normaliseConfig, reviewReasons } from "../src/crew-config.mjs";
import { mergeStep } from "../src/crew-kit.mjs";
import { assessRisk, baseFreshness, behaviourGuard, commitAndPush, defaultRun, openWorkspace, refreshBranch } from "../src/git-workspace.mjs";

Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Night Shift Test", GIT_AUTHOR_EMAIL: "night-shift@example.invalid",
  GIT_COMMITTER_NAME: "Night Shift Test", GIT_COMMITTER_EMAIL: "night-shift@example.invalid"
});

const flagsSource = (states) => `const states = ${JSON.stringify(states)};\nexport const isEnabled = (name) => states[name] === true;\n`;
const appSource = `import { isEnabled } from "./flags.mjs";
export function route() { return isEnabled("old_flow") ? "/new" : "/old"; }
export function banner() { return isEnabled("keep_me") ? "on" : "off"; }
`;
const cleaned = `import { isEnabled } from "./flags.mjs";
export function route() { return "/new"; }
export function banner() { return isEnabled("keep_me") ? "on" : "off"; }
`;
// The test of the kept behaviour, and one for the branch being removed, named as the crew's convention says.
const appTest = `import assert from "node:assert/strict";
import { test } from "node:test";
import { banner, route } from "../src/app.mjs";
import { isEnabled } from "../src/flags.mjs";
test("routes to the new page", () => assert.equal(route(), "/new"));
test("the banner stays off", () => assert.equal(banner(), "off"));
test("legacy behaviour (flag old_flow): the flag is on", () => assert.equal(isEnabled("old_flow"), true));
`;

async function git(cwd, ...args) {
  return String((await defaultRun("git", args, { cwd })).stdout).trim();
}

async function writeFiles(root, files) {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), text);
  }
}

async function makeRepo(context) {
  const root = await mkdtemp(join(tmpdir(), "night-shift-guard-"));
  context.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const repo = join(root, "repo");
  const dir = join(root, "work");
  await git(root, "init", "--bare", "-b", "main", remote);
  await git(root, "init", "-b", "main", seed);
  await writeFiles(seed, {
    "sample-app/flags/approvals.json": JSON.stringify({ flags: [{ name: "old_flow" }, { name: "keep_me" }] }),
    "sample-app/src/app.mjs": appSource,
    "sample-app/src/flags.mjs": flagsSource({ old_flow: true, keep_me: false }),
    "sample-app/test/app.test.mjs": appTest
  });
  await git(seed, "add", "-A");
  await git(seed, "commit", "-m", "seed");
  await git(seed, "remote", "add", "origin", remote);
  await git(seed, "push", "origin", "main");
  await git(root, "clone", remote, repo);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  return { seed, repo, dir };
}

async function commitAll(dir, message) {
  await git(dir, "add", "-A");
  await git(dir, "commit", "-m", message);
  return git(dir, "rev-parse", "HEAD");
}

test("the behaviour guard passes a removal that keeps behaviour, skipping only the removed branch's tests", async (context) => {
  const { dir } = await makeRepo(context);
  await writeFiles(dir, { "sample-app/src/app.mjs": cleaned, "sample-app/src/flags.mjs": flagsSource({ keep_me: false }) });
  const guard = await behaviourGuard({ dir, flag: "old_flow" });
  assert.equal(guard.ok, true, guard.output);
  assert.equal(guard.ran, 1);
  assert.match(guard.output, /# pass 2/);
  assert.doesNotMatch(guard.output, /legacy behaviour/);
});

test("the behaviour guard fails a change that edits a test to fit new behaviour, and leaves no files behind", async (context) => {
  const { dir } = await makeRepo(context);
  // The flag is removed, but the kept banner changes too, and the change's own test is edited to match.
  await writeFiles(dir, {
    "sample-app/src/app.mjs": cleaned.replace('? "on" : "off"', '? "on" : "on"'),
    "sample-app/src/flags.mjs": flagsSource({ keep_me: false }),
    "sample-app/test/app.test.mjs": appTest.replace('assert.equal(banner(), "off")', 'assert.equal(banner(), "on")')
      .replace(/test\("legacy behaviour[^\n]*\n/, "")
  });
  const guard = await behaviourGuard({ dir, flag: "old_flow" });
  assert.equal(guard.ok, false);
  assert.match(guard.problems[0], /main's own tests fail on this change \(the banner stays off\)/);
  assert.match(guard.problems[0], /\. Keep the old_flow behaviour that stays exactly as it is, and do not edit tests to fit a new behaviour$/);
  assert.equal(await git(dir, "status", "--porcelain", "--", "sample-app/.behaviour-guard"), "");
});


test("the behaviour guard names each failed test once, from indented and top-level TAP lines", async (context) => {
  const { dir } = await makeRepo(context);
  const tap = ["TAP version 13", "# Subtest: banner", "    not ok 1 - name", "ok 2 - routes", "not ok 2 - the banner stays off", "not ok 3 - name"];
  // Git runs for real; only the node --test run is replaced by the failing output above.
  const run = async (cmd, args, options) => {
    if (cmd !== process.execPath) return defaultRun(cmd, args, options);
    throw Object.assign(new Error("tests failed"), { stdout: tap.join("\r\n") });
  };
  const guard = await behaviourGuard({ dir, flag: "old_flow", testDir: "sample-app/test///", run });
  assert.equal(guard.ran, 1);
  assert.match(guard.problems[0], /main's own tests fail on this change \(name; the banner stays off\)\./);
});

test("small changes merge on their own; approvals, deletions and big changes wait for a person", async (context) => {
  const { dir } = await makeRepo(context);
  await writeFiles(dir, { "sample-app/src/app.mjs": cleaned });
  const small = await assessRisk({ dir, sha: await commitAll(dir, "small") });
  assert.deepEqual({ needsReview: small.needsReview, files: small.files }, { needsReview: false, files: 1 });

  await writeFiles(dir, { "sample-app/flags/approvals.json": JSON.stringify({ flags: [] }) });
  await git(dir, "rm", "-q", "sample-app/test/app.test.mjs");
  const risky = await assessRisk({ dir, sha: await commitAll(dir, "risky") });
  assert.equal(risky.needsReview, true);
  assert.deepEqual(risky.reasons, [
    "changes sample-app/flags/approvals.json, which a person must review",
    "deletes sample-app/test/app.test.mjs"
  ]);
  assert.deepEqual(reviewReasons({ numstat: Array.from({ length: 7 }, (_, i) => ({ added: 30, deleted: 0, path: `sample-app/src/${i}.mjs` })) }),
    ["7 files changed (more than 6)", "210 lines changed (more than 150)"]);
});

test("a branch behind main is brought up to date by a merge commit; a conflict pushes nothing", async (context) => {
  const { seed, repo, dir } = await makeRepo(context);
  await writeFiles(dir, { "sample-app/src/app.mjs": cleaned, "sample-app/src/flags.mjs": flagsSource({ keep_me: false }) });
  const checked = await commitAll(dir, "Retire old_flow");
  await git(dir, "push", "origin", "night-shift/old_flow");
  assert.deepEqual((await baseFreshness({ dir, sha: checked })).behindBy, 0);

  await writeFiles(seed, { "sample-app/README.md": "storefront\n" });
  await commitAll(seed, "main moves");
  await git(seed, "push", "origin", "main");
  const behind = await baseFreshness({ dir, sha: checked });
  assert.equal(behind.behindBy, 1);

  const local = await refreshBranch({ dir, sha: checked, branch: "night-shift/old_flow", push: false });
  assert.equal(local.ok, true);
  assert.equal(local.merged, true);
  assert.equal(await git(repo, "ls-remote", "origin", "refs/heads/night-shift/old_flow").then((line) => line.split(/\s/)[0]), checked,
    "nothing is pushed before the checks ran again");
  const pushed = await refreshBranch({ dir, sha: checked, branch: "night-shift/old_flow", push: true });
  assert.equal(pushed.merged, false, "a second call reuses the merge commit (a kill between merge and push)");
  assert.equal(pushed.sha, local.sha);
  assert.equal((await baseFreshness({ dir, sha: pushed.sha })).behindBy, 0);

  // Main changes the same line: the merge conflicts, is aborted and nothing is pushed.
  await writeFiles(seed, { "sample-app/src/app.mjs": appSource.replace('"/old"', '"/legacy"') });
  await commitAll(seed, "conflicting change");
  await git(seed, "push", "origin", "main");
  const conflict = await refreshBranch({ dir, sha: pushed.sha, branch: "night-shift/old_flow" });
  assert.equal(conflict.ok, false);
  assert.match(conflict.reason, /conflicts/);
  assert.equal(await git(dir, "rev-parse", "HEAD"), pushed.sha);
  assert.equal(await git(dir, "status", "--porcelain"), "");
});

test("a git index.lock left by a kill mid-write does not stop the resumed crew from committing", async (context) => {
  // Found by `npm run plug-test -- --every-step`: a kill inside `git add` left the lock, and the resumed publish failed.
  const { repo, dir } = await makeRepo(context);
  await writeFiles(dir, { "sample-app/src/app.mjs": cleaned, "sample-app/src/flags.mjs": flagsSource({ keep_me: false }) });
  const gitDir = await git(dir, "rev-parse", "--absolute-git-dir");
  await writeFile(join(gitDir, "index.lock"), "");
  await assert.rejects(git(dir, "add", "-A"), /index.lock/);
  const reopened = await openWorkspace({ repo, dir, flag: "old_flow" });
  assert.equal(reopened.clearedLock, true);
  await writeFile(join(gitDir, "index.lock"), "");
  const sha = await commitAndPush({ dir, flag: "old_flow", message: "Retire old_flow" });
  assert.equal(await git(repo, "ls-remote", "origin", "refs/heads/night-shift/old_flow").then((line) => line.split(/\s/)[0]), sha);
});

/** Fake deps for the merge step: a passed pull request whose base can move, and a log of what happened. */
function mergeDeps({ behindBy = 0, risk = { needsReview: false, reasons: [], files: 2, lines: 20 }, refreshedGate = "passed", refreshedCi = "passed",
  freshnessError = null, mergedAt = null, worktreeHead = "new" } = {}) {
  const calls = [];
  let behind = behindBy;
  const deps = {
    calls,
    getPullRequest: async () => (mergedAt ? { merged: true, headSha: mergedAt, mergeCommitSha: "landed" } : { merged: false, headSha: "old" }),
    readPullRequestGate: async () => ({ status: "passed" }),
    readPullRequestIssues: async () => [],
    commentOnPullRequest: async ({ body }) => calls.push(`comment: ${body}`),
    updateLocalMain: async () => ({ updated: true }),
    assessRisk: async () => risk,
    baseFreshness: async ({ sha }) => {
      if (freshnessError) throw new Error(freshnessError);
      return { behindBy: sha === "old" ? behind : 0, mainSha: "main2" };
    },
    refreshBranch: async ({ push }) => {
      calls.push(push ? "push refreshed" : "merge main in");
      return { ok: true, sha: "new", merged: !push };
    },
    runTests: async () => ({ ok: true, output: "" }),
    findOrOpenPullRequest: async () => ({ number: 7, html_url: "https://example.invalid/pull/7" }),
    waitForPullRequestAnalysis: async ({ revision }) => {
      calls.push(`sonar waits for ${revision}`);
      return { status: "analysed", revisionVerified: true };
    },
    waitForBranchChecks: async ({ sha }) => ({ status: sha === "new" ? refreshedCi : "passed", failedJobs: [] }),
    worktreeHead: async () => worktreeHead,
    mergePullRequest: async ({ sha }) => {
      calls.push(`merge ${sha}`);
      return { merged: true, sha: `squash-of-${sha}` };
    }
  };
  deps.readPullRequestGate = async () => {
    const refreshed = calls.includes("push refreshed");
    return { status: refreshed ? refreshedGate : "passed" };
  };
  return deps;
}

const published = {
  status: "passed", branch: "night-shift/old_flow", sha: "old", title: "Retire feature flag old_flow", sessions: ["sess_1"],
  pr: { number: 7, url: "https://example.invalid/pull/7" }, ci: { status: "passed" }, gate: { status: "passed" }
};
const scopeOk = async () => ({ ok: true, problems: [], changedFiles: ["sample-app/src/app.mjs"] });

test("the merge step holds a risky change for a person and merges nothing", async () => {
  const deps = mergeDeps({ risk: { needsReview: true, reasons: ["deletes sample-app/test/app.test.mjs"], files: 1, lines: 9 } });
  const result = await mergeStep(deps, { publish: published, dir: "work", checkScope: scopeOk });
  assert.equal(result.status, "held");
  assert.equal(result.needsReview, true);
  assert.match(result.reason, /needs a human review: deletes sample-app\/test\/app.test.mjs/);
  assert.equal(deps.calls.some((call) => call.startsWith("merge ")), false);
});

test("the merge step re-checks a branch that fell behind main and merges only the re-checked head", async () => {
  const deps = mergeDeps({ behindBy: 2 });
  const said = [];
  const result = await mergeStep(deps, { publish: published, dir: "work", checkScope: scopeOk, say: async (role, text) => said.push(`${role}: ${text}`) });
  assert.equal(result.status, "merged");
  assert.equal(result.mergedHead, "new");
  assert.deepEqual(deps.calls, ["merge main in", "push refreshed", "sonar waits for new", "merge new"]);
  assert.deepEqual(result.refresh, { from: "old", behindBy: 2, mainSha: "main2", localChecks: { ok: true, problems: [] }, to: "new", ci: "passed", gate: "passed", issues: 0 });
  assert.match(said[0], /^Merger: main moved 2 commits since the checks ran on old/);
});

test("the merge step fails closed: a failed re-check, a failed CI run or an unknown base all hold the change", async () => {
  for (const [options, reason] of [
    [{ behindBy: 1, refreshedGate: "failed" }, /the SonarQube gate on the updated branch is failed/],
    [{ behindBy: 1, refreshedCi: "failed" }, /GitHub Actions did not pass on the updated branch/],
    [{ freshnessError: "network down" }, /could not tell whether the checks ran on the latest main: network down/]
  ]) {
    const deps = mergeDeps(options);
    const result = await mergeStep(deps, { publish: published, dir: "work", checkScope: scopeOk });
    assert.equal(result.status, "held");
    assert.match(result.reason, reason);
    assert.equal(deps.calls.some((call) => call.startsWith("merge ") && call !== "merge main in"), false, JSON.stringify(deps.calls));
  }
});

test("after a kill right after the merge, the step finds the re-checked head merged and does not merge again", async () => {
  const deps = mergeDeps({ behindBy: 1, mergedAt: "new", worktreeHead: "new" });
  const result = await mergeStep(deps, { publish: published, dir: "work", checkScope: scopeOk });
  assert.equal(result.status, "merged");
  assert.equal(result.sha, "landed");
  assert.deepEqual(deps.calls, []);
});

test("the crew config rejects paths outside the repository and an app folder that does not hold the tests", () => {
  assert.throws(() => normaliseConfig({ app: { root: "../elsewhere" } }), /relative path inside the repository/);
  assert.throws(() => normaliseConfig({ app: { root: "shop", src: "shop/src", test: "tests", approvals: "shop/flags.json" } }), /app.test must be inside app.root/);
  assert.equal(normaliseConfig({ app: { root: "shop", src: "shop/src", test: "shop/test", approvals: "shop/flags.json" } }).app.test, "shop/test");
  assert.equal(normaliseConfig({ app: { root: "shop///", src: "shop/src", test: "shop/test", approvals: "shop/flags.json" } }).app.root, "shop");
  assert.throws(() => normaliseConfig({ review: { maxChangedLines: -1 } }), /whole number/);
});

test("PR #14 replay: hold the actual S2871 repair before push, allow a source-only repair", async (context) => {
  const { dir } = await makeRepo(context);
  const { default: snapshots } = await import("./fixtures/pr14.json", { with: { type: "json" } });
  await writeFiles(dir, snapshots["54d3893"]);
  const flag = "old_flow";
  const repairBase = await commitAndPush({ dir, flag, message: "pre-repair" });
  const repair = () => commitAndPush({ dir, flag, message: "fix", repairBase });
  await writeFiles(dir, snapshots.b8f94bb);
  await assert.rejects(repair, { code: "REPAIR_CHANGED_TESTS", message: /loyalty.test.mjs/ });
  assert.equal(await git(dir, "rev-parse", "HEAD"), repairBase);
  assert.equal((await git(dir, "ls-remote", "origin", "refs/heads/night-shift/old_flow")).split(/\s/)[0], repairBase);
  const src = "sample-app/src/loyalty.mjs";
  await writeFiles(dir, { ...snapshots["54d3893"], [src]: snapshots["54d3893"][src].replace("thresholds.sort()", "thresholds.sort((a, b) => a - b)") });
  assert.notEqual(await repair(), repairBase);
});

test("repair guard checks new tests and locally committed deletions against the published SHA", async (context) => {
  const { dir } = await makeRepo(context);
  const repairBase = await git(dir, "rev-parse", "HEAD");
  const repair = () => commitAndPush({ dir, flag: "old_flow", message: "fix", repairBase });
  await git(dir, "rm", "sample-app/test/app.test.mjs");
  await commitAll(dir, "remove assertion");
  await assert.rejects(repair, { code: "REPAIR_CHANGED_TESTS", message: /app.test.mjs/ });
  await writeFiles(dir, { "sample-app/test/app.test.mjs": appTest, "sample-app/test/new.test.mjs": appTest });
  await assert.rejects(repair, { code: "REPAIR_CHANGED_TESTS", message: /new.test.mjs/ });
});
