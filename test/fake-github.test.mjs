import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFakeGitHub } from "../scripts/plug-test/fake-github.mjs";
import { createCrewDeps } from "../src/crew-deps.mjs";
import { defaultRun } from "../src/git-workspace.mjs";

// Commits in the temporary repository need an identity; set it for this test process only.
Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Night Shift Test", GIT_AUTHOR_EMAIL: "night-shift@example.invalid",
  GIT_COMMITTER_NAME: "Night Shift Test", GIT_COMMITTER_EMAIL: "night-shift@example.invalid"
});

// The plug test's fake GitHub, checked on one repository, so this needs no push transport.
test("the plug test's fake GitHub opens, comments on and squash-merges a pull request for the real client", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "night-shift-fake-github-"));
  context.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }));
  const repo = join(root, "repo");
  const git = async (...args) => String((await defaultRun("git", args, { cwd: repo })).stdout).trim();
  await defaultRun("git", ["init", "-b", "main", repo], { cwd: root });
  await writeFile(join(repo, "app.txt"), "old\n");
  await git("add", "-A");
  await git("commit", "-m", "seed");
  const base = await git("rev-parse", "main");
  await git("checkout", "-q", "-b", "night-shift/x");
  await writeFile(join(repo, "app.txt"), "new\n");
  await git("commit", "-am", "change");
  const head = await git("rev-parse", "HEAD");

  const stateFile = join(root, "pulls.json");
  const deps = createCrewDeps({
    root: repo, projectKey: "p", tirionBin: "tirion", tirionModel: "m", githubRepository: "night-shift/plug-test",
    githubFetch: createFakeGitHub({ repo, stateFile })
  });
  const request = { head: "night-shift/x", base: "main", title: "Retire feature flag x", body: "B" };
  const opened = await deps.findOrOpenPullRequest(request);
  assert.deepEqual([opened.number, opened.sha], [1, head]);
  assert.equal((await deps.findOrOpenPullRequest(request)).number, 1, "an open pull request is reused");
  assert.equal((await deps.commentOnPullRequest({ number: 1, body: "held" })).commented, true);
  assert.equal((await deps.commentOnPullRequest({ number: 1, body: "held" })).commented, false);

  await assert.rejects(deps.mergePullRequest({ number: 1, sha: base, title: "t" }), /HTTP 409/);
  const merged = await deps.mergePullRequest({ number: 1, sha: head, title: "Retire feature flag x (#1)" });
  assert.equal(merged.merged, true);
  assert.equal(await git("rev-parse", "main"), merged.sha);
  assert.equal(await git("rev-parse", "main^"), base);
  assert.equal(await git("show", "main:app.txt"), "new");
  assert.deepEqual(await deps.getPullRequest({ number: 1 }),
    { number: 1, state: "closed", merged: true, headSha: head, mergeCommitSha: merged.sha });
});
