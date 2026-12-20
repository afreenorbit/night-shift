import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  checkJanitorScope, checkScope, closeWorkspace, commitAndPush, defaultRun, mergeToMain, npmCommand, openWorkspace, runTests
} from "../src/git-workspace.mjs";

// Commits in the temporary repositories need an identity; set it for this test process only.
Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Night Shift Test", GIT_AUTHOR_EMAIL: "night-shift@example.invalid",
  GIT_COMMITTER_NAME: "Night Shift Test", GIT_COMMITTER_EMAIL: "night-shift@example.invalid"
});

const appSource = `import { isEnabled } from "./flags.mjs";
export function route() { return isEnabled("old_flow") ? "/new" : "/old"; }
export function banner() { return isEnabled("keep_me") ? "on" : "off"; }
`;
const cleanedSource = `import { isEnabled } from "./flags.mjs";
export function route() { return "/new"; }
export function banner() { return isEnabled("keep_me") ? "on" : "off"; }
`;
const flagsSource = (states) => `const states = ${JSON.stringify(states)};
export const isEnabled = (name) => states[name] === true;
`;
const appTest = `import assert from "node:assert/strict";
import { test } from "node:test";
import { route } from "../src/app.mjs";
test("routes to the new page", () => assert.equal(route(), "/new"));
`;

// The worktree's `npm test` runs the sample-app tests and one repository-level test outside sample-app/.
const packageJson = `${JSON.stringify({
  name: "demo", private: true, scripts: { test: "node --test sample-app/test/*.test.mjs test/*.test.mjs" }
})}\n`;
const repoTest = `import assert from "node:assert/strict";
import { test } from "node:test";
test("the repository is fine", () => assert.ok(true));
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
  const root = await mkdtemp(join(tmpdir(), "night-shift-git-"));
  context.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const repo = join(root, "repo");
  const dir = join(root, "work");
  await git(root, "init", "--bare", "-b", "main", remote);
  await git(root, "init", "-b", "main", seed);
  await writeFiles(seed, {
    "README.md": "# demo\n",
    "package.json": packageJson,
    "sample-app/flags/approvals.json": JSON.stringify({ flags: [{ name: "old_flow" }, { name: "keep_me" }] }),
    "sample-app/src/app.mjs": appSource,
    "sample-app/src/flags.mjs": flagsSource({ old_flow: true, keep_me: false }),
    "sample-app/test/app.test.mjs": appTest,
    "test/repo.test.mjs": repoTest
  });
  await git(seed, "add", "-A");
  await git(seed, "commit", "-m", "seed");
  await git(seed, "remote", "add", "origin", remote);
  await git(seed, "push", "origin", "main");
  await git(root, "clone", remote, repo);
  const pushToMain = async (text) => {
    await git(seed, "pull", "--ff-only", "origin", "main");
    await writeFile(join(seed, "README.md"), text);
    await git(seed, "commit", "-am", `readme: ${text.trim()}`);
    await git(seed, "push", "origin", "main");
    return git(seed, "rev-parse", "HEAD");
  };
  return { root, remote, seed, repo, dir, pushToMain };
}

async function removeOldFlow(dir) {
  await writeFiles(dir, {
    "sample-app/src/app.mjs": cleanedSource,
    "sample-app/src/flags.mjs": flagsSource({ keep_me: false })
  });
}

test("opens a worktree on the flag branch and reuses it after a restart", async (context) => {
  const { repo, dir } = await makeRepo(context);
  const opened = await openWorkspace({ repo, dir, flag: "old_flow" });
  assert.deepEqual(opened, { dir, branch: "night-shift/old_flow", reused: false });
  assert.equal(await git(dir, "rev-parse", "--abbrev-ref", "HEAD"), "night-shift/old_flow");
  assert.equal(await git(dir, "rev-parse", "HEAD"), await git(repo, "rev-parse", "origin/main"));

  await writeFile(join(dir, "sample-app", "src", "app.mjs"), cleanedSource);
  const reopened = await openWorkspace({ repo, dir, flag: "old_flow" });
  assert.equal(reopened.reused, true);
  assert.equal(await git(dir, "status", "--porcelain"), "M sample-app/src/app.mjs");
  await assert.rejects(openWorkspace({ repo, dir: join(dir, "..", "other"), flag: "bad flag" }), TypeError);
});

test("the scope check accepts only a complete removal inside sample-app", async (context) => {
  const { repo, dir } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });

  const untouched = await checkScope({ dir, flag: "old_flow" });
  assert.equal(untouched.ok, false);
  assert.deepEqual(untouched.changedFiles, []);
  assert.ok(untouched.problems.includes("no files changed"));
  assert.ok(untouched.problems.some((problem) => problem.includes("still appears in sample-app/src/app.mjs")));

  await removeOldFlow(dir);
  await writeFile(join(dir, "README.md"), "# changed\n");
  const outside = await checkScope({ dir, flag: "old_flow" });
  assert.equal(outside.ok, false);
  assert.deepEqual(outside.problems, ["changed files outside sample-app/: README.md"]);

  await git(dir, "checkout", "--", "README.md");
  const clean = await checkScope({ dir, flag: "old_flow" });
  assert.deepEqual(clean, {
    ok: true, changedFiles: ["sample-app/src/app.mjs", "sample-app/src/flags.mjs"], problems: []
  });

  await writeFiles(dir, { "sample-app/test/legacy.test.mjs": "// old_flow legacy\n" });
  const leftover = await checkScope({ dir, flag: "old_flow" });
  assert.ok(leftover.changedFiles.includes("sample-app/test/legacy.test.mjs"));
  assert.deepEqual(leftover.problems, ["flag old_flow still appears in sample-app/test/legacy.test.mjs"]);
  await rm(join(dir, "sample-app", "test", "legacy.test.mjs"));

  await writeFiles(dir, {
    "sample-app/src/app.mjs": 'export function route() { return "/new"; }\nexport function banner() { return "off"; }\n',
    "sample-app/src/flags.mjs": flagsSource({})
  });
  const tooMuch = await checkScope({ dir, flag: "old_flow" });
  assert.deepEqual(tooMuch.problems, ["flag keep_me was removed too, but only old_flow may go"]);
});

test("the janitor scope allows only the target file and sample-app/test, with no flag rule", async (context) => {
  // origin/main is set by hand, so this test needs no clone, fetch or push transport.
  const root = await mkdtemp(join(tmpdir(), "night-shift-janitor-scope-"));
  context.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }));
  const repo = join(root, "repo");
  const dir = join(root, "work");
  await git(root, "init", "-b", "main", repo);
  await writeFiles(repo, {
    "README.md": "# demo\n",
    "sample-app/flags/approvals.json": JSON.stringify({ flags: [{ name: "old_flow" }, { name: "keep_me" }] }),
    "sample-app/src/app.mjs": appSource,
    "sample-app/src/flags.mjs": flagsSource({ old_flow: true, keep_me: false }),
    "sample-app/test/app.test.mjs": appTest
  });
  await git(repo, "add", "-A");
  await git(repo, "commit", "-m", "seed");
  await git(repo, "update-ref", "refs/remotes/origin/main", "HEAD");
  await git(repo, "worktree", "add", "-b", "night-shift/sonar-app", dir, "origin/main");
  const file = "sample-app/src/app.mjs";

  assert.deepEqual(await checkJanitorScope({ dir, file }), { ok: false, changedFiles: [], problems: ["no files changed"] });

  // Removing a flag is not the janitor's business, but the scope check only looks at which files changed.
  await writeFiles(dir, { [file]: cleanedSource, "sample-app/test/app-extra.test.mjs": appTest });
  assert.deepEqual(await checkJanitorScope({ dir, file }), {
    ok: true, changedFiles: ["sample-app/src/app.mjs", "sample-app/test/app-extra.test.mjs"], problems: []
  });

  await writeFiles(dir, { "sample-app/src/flags.mjs": flagsSource({ keep_me: false }), "README.md": "# changed\n" });
  const outside = await checkJanitorScope({ dir, file });
  assert.equal(outside.ok, false);
  assert.deepEqual(outside.problems, [
    "changed files other than sample-app/src/app.mjs and sample-app/test/: README.md, sample-app/src/flags.mjs"
  ]);
  await assert.rejects(checkJanitorScope({ dir, file: "src/shift.mjs" }), /only changes files under sample-app\/src/);
});

test("runs the repository's whole npm test in the worktree, not only the sample-app tests", async (context) => {
  const { repo, dir } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  const passing = await runTests({ dir });
  assert.equal(passing.ok, true, passing.output);
  assert.match(passing.output, /pass 2/);

  await writeFile(join(dir, "sample-app", "src", "app.mjs"), 'export function route() { return "/old"; }\n');
  const failing = await runTests({ dir });
  assert.equal(failing.ok, false);
  assert.match(failing.output, /fail 1/);
  assert.ok(failing.output.length <= 4000);

  // A test outside sample-app/ fails the local checks too.
  await removeOldFlow(dir);
  await writeFile(join(dir, "test", "repo.test.mjs"), repoTest.replace("assert.ok(true)", "assert.ok(false)"));
  const outside = await runTests({ dir });
  assert.equal(outside.ok, false, outside.output);
  assert.match(outside.output, /the repository is fine/);
});

test("npm is started through Node and npm's own script when it can be found, without a shell", () => {
  const execPath = join("/opt", "node", "bin", "node");
  const unixNpm = join("/opt", "node", "bin", "..", "lib", "node_modules", "npm", "bin", "npm-cli.js");
  assert.deepEqual(npmCommand({ env: { npm_execpath: "/x/npm-cli.js" }, execPath, exists: () => true }), { cmd: execPath, args: ["/x/npm-cli.js"] });
  assert.deepEqual(npmCommand({ env: {}, execPath, exists: (path) => path === unixNpm }), { cmd: execPath, args: [unixNpm] });
  assert.deepEqual(npmCommand({ env: { npm_execpath: "/x/yarn.js" }, execPath, platform: "linux", exists: () => false }), { cmd: "npm", args: [] });
  assert.deepEqual(npmCommand({ env: {}, execPath, platform: "win32", exists: () => false }), { cmd: "npm.cmd", args: [] });
});

test("pushes the flag branch, then rebases onto a moved main and merges it", async (context) => {
  const { repo, dir, remote, pushToMain } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  const sha = await commitAndPush({ dir, flag: "old_flow", message: "Remove flag old_flow" });
  assert.equal(await git(remote, "rev-parse", "refs/heads/night-shift/old_flow"), sha);
  assert.equal(await git(dir, "log", "-1", "--format=%an %s"), "Night Shift Test Remove flag old_flow");
  assert.equal(await commitAndPush({ dir, flag: "old_flow", message: "again" }), sha, "nothing new to commit");

  const moved = await pushToMain("# moved on\n");
  const merged = await mergeToMain({ dir });
  assert.equal(merged.status, "merged", merged.reason);
  assert.equal(merged.attempts, 1);
  assert.equal(await git(remote, "rev-parse", "refs/heads/main"), merged.sha);
  assert.equal(await git(remote, "rev-parse", `${merged.sha}^`), moved);
  assert.equal(await git(remote, "show", `${merged.sha}:sample-app/src/app.mjs`), cleanedSource.trim());

  await closeWorkspace({ repo, dir });
  await assert.rejects(access(dir));
  assert.ok(!(await git(repo, "worktree", "list")).includes("night-shift/old_flow"));
});

test("a push rejected because main moved is retried once", async (context) => {
  const { repo, dir, remote, pushToMain } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  await commitAndPush({ dir, flag: "old_flow", message: "Remove flag old_flow" });

  let races = 1;
  const racingRun = async (cmd, args, options) => {
    if (cmd === "git" && args[0] === "push" && args.includes("HEAD:main") && races > 0) {
      races -= 1;
      await pushToMain(`# race ${races}\n`);
    }
    return defaultRun(cmd, args, options);
  };
  const merged = await mergeToMain({ dir, run: racingRun });
  assert.equal(merged.status, "merged", merged.reason);
  assert.equal(merged.attempts, 2);
  assert.equal(await git(remote, "rev-parse", "refs/heads/main"), merged.sha);

  races = 2;
  await writeFile(join(dir, "sample-app", "src", "extra.mjs"), "export const extra = 1;\n");
  await commitAndPush({ dir, flag: "old_flow", message: "extra" });
  const before = await git(remote, "rev-parse", "refs/heads/main");
  const rejected = await mergeToMain({ dir, run: racingRun });
  assert.equal(rejected.status, "failed");
  assert.match(rejected.reason, /rejected/);
  assert.equal(rejected.attempts, 2);
  assert.notEqual(await git(remote, "rev-parse", "refs/heads/main"), before, "only the racing commits landed");
  assert.equal(await git(remote, "cat-file", "-e", "refs/heads/main:sample-app/src/extra.mjs").catch(() => "missing"), "missing");
});

test("nothing reaches main when the tests fail after the rebase", async (context) => {
  const { repo, dir, remote } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  await commitAndPush({ dir, flag: "old_flow", message: "Remove flag old_flow" });
  const before = await git(remote, "rev-parse", "refs/heads/main");
  const result = await mergeToMain({ dir, tests: async () => ({ ok: false, output: "1 failing" }) });
  assert.equal(result.status, "failed");
  assert.match(result.reason, /tests failed/);
  assert.equal(result.output, "1 failing");
  assert.equal(await git(remote, "rev-parse", "refs/heads/main"), before);
});
