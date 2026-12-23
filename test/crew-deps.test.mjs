import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { functionModel } from "@future-agi/omega-core/testing";
import { createCrewDeps, grepFlag, readApprovals } from "../src/crew-deps.mjs";
import { defaultRun } from "../src/git-workspace.mjs";
import { runJanitorWorkflow } from "../src/janitor-workflow.mjs";
import { createFakeDeps } from "./helpers/fake-crew.mjs";

// Commits in the temporary repositories need an identity; set it for this test process only.
Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Night Shift Test", GIT_AUTHOR_EMAIL: "night-shift@example.invalid",
  GIT_COMMITTER_NAME: "Night Shift Test", GIT_COMMITTER_EMAIL: "night-shift@example.invalid"
});

async function git(cwd, ...args) {
  return String((await defaultRun("git", args, { cwd })).stdout).trim();
}

async function writeFiles(root, files) {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), text);
  }
}

test("reads approvals and flag mentions from origin/main, not from the local checkout", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "night-shift-deps-"));
  context.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const repo = join(root, "repo");
  await git(root, "init", "-b", "main", seed);
  await writeFiles(seed, {
    "sample-app/flags/approvals.json": JSON.stringify({ environments: ["prod"], flags: [{ name: "rounding_v2" }] }),
    "sample-app/src/pricing.mjs": 'if (isEnabled("rounding_v2")) round();\n',
    "src/other.mjs": "// rounding_v2 outside sample-app\n"
  });
  await git(seed, "add", "-A");
  await git(seed, "commit", "-m", "seed");
  // The remote is filled by fetching, not pushing, so the test needs no push transport.
  await git(root, "clone", "--bare", seed, remote);
  await git(root, "clone", remote, repo);

  // main moves on after the clone; the crew must see it.
  await writeFiles(seed, {
    "sample-app/flags/approvals.json": JSON.stringify({ environments: ["prod"], flags: [{ name: "rounding_v2" }, { name: "fuzzy_search" }] }),
    "sample-app/test/pricing.test.mjs": "// rounding_v2 legacy test\n"
  });
  await git(seed, "add", "-A");
  await git(seed, "commit", "-m", "more");
  await git(remote, "fetch", seed, "+main:main");

  const approvals = await readApprovals({ repo });
  assert.deepEqual(approvals.flags.map(({ name }) => name), ["rounding_v2", "fuzzy_search"]);
  assert.deepEqual(await grepFlag({ repo, flag: "rounding_v2" }), [
    'sample-app/src/pricing.mjs:1:if (isEnabled("rounding_v2")) round();',
    "sample-app/test/pricing.test.mjs:1:// rounding_v2 legacy test"
  ]);
  assert.deepEqual(await grepFlag({ repo, flag: "never_used" }), []);
  await assert.rejects(grepFlag({ repo, flag: "--bad" }), /Invalid flag name/);

  const deps = createCrewDeps({ root: repo, projectKey: "sample", tirionBin: "tirion", tirionModel: "m" });
  assert.deepEqual(await deps.grepFlag({ flag: "fuzzy_search" }), []);
  for (const name of [
    "grepFlag", "readApprovals", "readMainGate", "openWorkspace", "checkScope", "runTests", "commitAndPush", "resumePublished",
    "findOrOpenPullRequest", "getPullRequest", "mergePullRequest", "closePullRequest", "commentOnPullRequest", "updateLocalMain",
    "waitForPullRequestAnalysis", "waitForBranchChecks", "readPullRequestGate", "readPullRequestIssues", "closeWorkspace", "runTirion",
    "cleanupPrompt", "readMainIssues", "checkJanitorScope", "sonarFixPrompt"
  ]) {
    assert.equal(typeof deps[name], "function", name);
  }
  assert.equal(deps.mergeToMain, undefined, "nothing pushes to main");
});

test("main's own test failing on a cleanup stops the janitor job before anything is pushed", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "night-shift-deps-"));
  context.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }));
  const seed = join(root, "seed");
  const remote = join(root, "remote.git");
  const repo = join(root, "repo");
  const file = "sample-app/src/banner.mjs";
  const source = 'export function banner(on) { return on ? "on" : "off"; }\n';
  const bannerTest = (expected) => 'import assert from "node:assert/strict";\nimport { test } from "node:test";\n' +
    `import { banner } from "../src/banner.mjs";\ntest("the banner stays off", () => assert.equal(banner(false), "${expected}"));\n`;
  await git(root, "init", "-b", "main", seed);
  await writeFiles(seed, { [file]: source, "sample-app/test/banner.test.mjs": bannerTest("off") });
  await git(seed, "add", "-A");
  await git(seed, "commit", "-m", "seed");
  await git(root, "clone", "--bare", seed, remote);
  await git(root, "clone", remote, repo);

  const real = createCrewDeps({ root: repo, projectKey: "sample", tirionBin: "tirion", tirionModel: "m" });
  // Tirion "cleans up" the file but changes what the banner does, and edits the change's own test to match:
  // the scope check and the change's own tests pass, main's own test does not.
  let sessions = 0;
  const tasks = [];
  const runTirion = async ({ dir, task }) => {
    tasks.push(task);
    sessions += 1;
    await writeFiles(dir, { [file]: source.replace('"off"', '"on"'), "sample-app/test/banner.test.mjs": bannerTest("on") });
    return { status: "succeeded", exitCode: 0, sessionId: `sess_${sessions}`, summary: "tirion: completed done", durationMs: 4, restarted: false };
  };
  const scopes = [];
  const fake = createFakeDeps({
    overrides: {
      openWorkspace: real.openWorkspace,
      runTirion,
      checkJanitorScope: async (args) => {
        const scope = await real.checkJanitorScope(args);
        scopes.push(scope);
        return scope;
      }
    }
  });
  const outcome = await runJanitorWorkflow({
    directory: join(root, "job"), job: "sonar-banner", file, model: functionModel({ respond: () => "Noted." }), deps: fake.deps,
    issues: [{ key: "AX-1", rule: "javascript:S1488", severity: "MINOR", message: "Return it", file, line: 1 }]
  });
  const result = outcome.output;
  assert.equal(result.outcome, "failed", JSON.stringify(outcome));
  assert.equal(result.build.status, "failed");
  assert.equal(result.publish.status, "skipped");
  for (const name of ["commitAndPush", "findOrOpenPullRequest", "mergePullRequest"]) assert.equal(fake.count(name), 0, name);
  assert.equal(scopes.length, 2);
  for (const scope of scopes) {
    assert.equal(scope.ok, false);
    assert.deepEqual(scope.changedFiles, [file, "sample-app/test/banner.test.mjs"]);
    assert.deepEqual(scope.guard, { ok: false, ran: 1 });
    assert.deepEqual(scope.problems, [
      "behaviour guard: main's own tests fail on this change (the banner stays off). " +
      "Keep the behaviour exactly as it is, and do not edit tests to fit a new behaviour"
    ]);
  }
  assert.equal(tasks.length, 2);
  const retry = tasks[1];
  assert.match(retry, /behaviour guard: main's own tests fail on this change \(the banner stays off\)/);
  assert.equal(await git(repo, "ls-remote", "origin", "night-shift/sonar-banner"), "", "nothing reached the remote");
});

test("GitHub calls carry the token, and only the pull request's own Actions runs are waited for", async () => {
  const requests = [];
  const githubFetch = async (url, options) => {
    requests.push({ url, authorization: options.headers.Authorization });
    return Response.json(url.includes("/actions/runs")
      ? { workflow_runs: [{ head_sha: "abc", status: "completed", conclusion: "success" }] }
      : []);
  };
  const deps = createCrewDeps({
    root: ".", projectKey: "sample", tirionBin: "tirion", tirionModel: "m", githubRepository: "a/b", githubToken: "secret-token", githubFetch
  });
  assert.equal((await deps.waitForBranchChecks({ branch: "night-shift/x", sha: "abc", timeoutMs: 1000 })).status, "passed");
  assert.match(requests[0].url, /\/repos\/a\/b\/actions\/runs\?branch=night-shift%2Fx&head_sha=abc&event=pull_request&/);
  await deps.closePullRequest({ number: 3 });
  assert.ok(requests.every(({ authorization }) => authorization === "Bearer secret-token"));
});
