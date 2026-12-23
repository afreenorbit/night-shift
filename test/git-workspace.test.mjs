import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  checkJanitorScope, checkScope, closeWorkspace, commitAndPush, defaultRun, npmCommand, openWorkspace, refreshBranch, resumePublished, runTests,
  updateLocalMain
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
  return { root, remote, seed, repo, dir };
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

test("a worktree locked as initializing was never finished: it is rebuilt complete and unlocked", async (context) => {
  const { repo, dir } = await makeRepo(context);
  await git(repo, "worktree", "add", "-B", "night-shift/old_flow", dir, "origin/main");
  await git(repo, "worktree", "lock", "--reason", "initializing", dir);
  await rm(join(dir, "sample-app", "src"), { recursive: true });
  await rm(join(dir, "README.md"));

  const opened = await openWorkspace({ repo, dir, flag: "old_flow" });
  assert.deepEqual(opened, { dir, branch: "night-shift/old_flow", reused: false, rebuilt: true });
  assert.equal(await git(dir, "rev-parse", "--abbrev-ref", "HEAD"), "night-shift/old_flow");
  assert.equal(await git(dir, "status", "--porcelain"), "");
  await access(join(dir, "sample-app", "src", "app.mjs"));
  await access(join(dir, "README.md"));
  const listed = await git(repo, "worktree", "list", "--porcelain");
  assert.doesNotMatch(listed, /^locked/m);
  assert.match(listed, /^branch refs\/heads\/night-shift\/old_flow$/m);

  const again = await openWorkspace({ repo, dir, flag: "old_flow" });
  assert.deepEqual(again, { dir, branch: "night-shift/old_flow", reused: true });
});

test("a worktree locked for another reason is reused with its uncommitted change", async (context) => {
  const { repo, dir } = await makeRepo(context);
  await git(repo, "worktree", "add", "-B", "night-shift/old_flow", dir, "origin/main");
  await git(repo, "worktree", "lock", "--reason", "on a usb stick", dir);
  await writeFile(join(dir, "sample-app", "src", "app.mjs"), cleanedSource);

  const reopened = await openWorkspace({ repo, dir, flag: "old_flow" });
  assert.deepEqual(reopened, { dir, branch: "night-shift/old_flow", reused: true });
  assert.equal(await git(dir, "status", "--porcelain"), "M sample-app/src/app.mjs");
  assert.match(await git(repo, "worktree", "list", "--porcelain"), /^locked on a usb stick$/m);
});

test("the scope problems name at most 10 files and count the rest", async (context) => {
  const { repo, dir } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  const names = Array.from({ length: 11 }, (_, index) => `other/f${String(index).padStart(2, "0")}.txt`);
  const file = "sample-app/src/app.mjs";

  await writeFiles(dir, Object.fromEntries(names.slice(0, 10).map((name) => [name, "x\n"])));
  const ten = `changed files other than ${file} and sample-app/test/: ${names.slice(0, 10).join(", ")}`;
  assert.deepEqual((await checkJanitorScope({ dir, file })).problems, [ten]);
  assert.deepEqual((await checkScope({ dir, flag: "old_flow" })).problems[0],
    `changed files outside sample-app/: ${names.slice(0, 10).join(", ")}`);

  await writeFiles(dir, { [names[10]]: "x\n" });
  const eleven = await checkJanitorScope({ dir, file });
  assert.deepEqual(eleven.problems, [`${ten.replace(/: .*$/, ": ")}${names.slice(0, 10).join(", ")} and 1 more`]);
  assert.equal(eleven.changedFiles.length, 11, "changedFiles stays complete");
  assert.equal((await checkScope({ dir, flag: "old_flow" })).problems[0],
    `changed files outside sample-app/: ${names.slice(0, 10).join(", ")} and 1 more`);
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

test("the change's tests never get the crew's GitHub token", async () => {
  let env;
  const before = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = "secret";
  try {
    await runTests({ dir: ".", run: async (_cmd, _args, options) => { env = options.env; return { stdout: "" }; } });
  } finally {
    if (before === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = before;
  }
  assert.deepEqual(Object.keys(env).filter((key) => /^(GITHUB|GH)_TOKEN$/i.test(key)), []);
});

test("npm is started through Node and npm's own script when it can be found, without a shell", () => {
  const execPath = join("/opt", "node", "bin", "node");
  const unixNpm = join("/opt", "node", "bin", "..", "lib", "node_modules", "npm", "bin", "npm-cli.js");
  assert.deepEqual(npmCommand({ env: { npm_execpath: "/x/npm-cli.js" }, execPath, exists: () => true }), { cmd: execPath, args: ["/x/npm-cli.js"] });
  assert.deepEqual(npmCommand({ env: {}, execPath, exists: (path) => path === unixNpm }), { cmd: execPath, args: [unixNpm] });
  assert.deepEqual(npmCommand({ env: { npm_execpath: "/x/yarn.js" }, execPath, platform: "linux", exists: () => false }), { cmd: "npm", args: [] });
  assert.deepEqual(npmCommand({ env: {}, execPath, platform: "win32", exists: () => false }), { cmd: "npm.cmd", args: [] });
});

test("pushes the flag branch, never main, and removes the worktree", async (context) => {
  const { repo, dir, remote } = await makeRepo(context);
  const before = await git(remote, "rev-parse", "refs/heads/main");
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  const sha = await commitAndPush({ dir, flag: "old_flow", message: "Remove flag old_flow" });
  assert.equal(await git(remote, "rev-parse", "refs/heads/night-shift/old_flow"), sha);
  assert.equal(await git(dir, "log", "-1", "--format=%an %s"), "Night Shift Test Remove flag old_flow");
  assert.equal(await commitAndPush({ dir, flag: "old_flow", message: "again" }), sha, "nothing new to commit");

  assert.equal(await git(remote, "rev-parse", "refs/heads/main"), before);

  await closeWorkspace({ repo, dir });
  await assert.rejects(access(dir));
  assert.ok(!(await git(repo, "worktree", "list")).includes("night-shift/old_flow"));
});

const notPublished = { published: false, repairs: 0, discarded: [] };

test("after a restart, nothing pushed yet means nothing is touched", async (context) => {
  const { repo, dir } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  await writeFiles(dir, { "sample-app/src/new.mjs": "export const x = 1;\n" });
  const before = await git(dir, "status", "--porcelain");
  assert.deepEqual(await resumePublished({ dir, flag: "old_flow" }), notPublished);
  assert.equal(await git(dir, "status", "--porcelain"), before, "the change that was about to be pushed stays");
});

test("after a restart, a pushed and clean branch is taken as it is", async (context) => {
  const { repo, dir } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  const sha = await commitAndPush({ dir, flag: "old_flow", message: "Retire feature flag old_flow" });
  assert.deepEqual(await resumePublished({ dir, flag: "old_flow" }), { published: true, sha, repairs: 0, discarded: [] });
  assert.equal(await git(dir, "rev-parse", "HEAD"), sha);
});

test("after a restart, half a repair in a tracked and a new file is dropped and the pushed rounds are counted", async (context) => {
  const { repo, dir } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  await commitAndPush({ dir, flag: "old_flow", message: "Retire feature flag old_flow" });
  await writeFiles(dir, { "sample-app/src/flags.mjs": flagsSource({ keep_me: true }) });
  const sha = await commitAndPush({ dir, flag: "old_flow", message: "Fix SonarQube findings for old_flow (round 1)", repairBase: "HEAD" });
  // Round 2 was cut off: one tracked file edited, one new file, neither checked.
  await writeFiles(dir, { "sample-app/src/app.mjs": "// half\n", "sample-app/src/half/extra.mjs": "export const half = 1;\n" });
  assert.deepEqual(await resumePublished({ dir, flag: "old_flow" }), {
    published: true, sha, repairs: 1, discarded: ["sample-app/src/app.mjs", "sample-app/src/half/extra.mjs"]
  });
  assert.equal(await git(dir, "status", "--porcelain"), "");
  assert.equal(await git(dir, "rev-parse", "HEAD"), sha);
  await assert.rejects(access(join(dir, "sample-app", "src", "half")));
});

test("after a restart, a repair committed but not pushed is dropped back to the pushed commit", async (context) => {
  const { repo, dir, remote } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  const sha = await commitAndPush({ dir, flag: "old_flow", message: "Retire feature flag old_flow" });
  await writeFiles(dir, { "sample-app/src/flags.mjs": flagsSource({ keep_me: true }) });
  await git(dir, "add", "-A");
  await git(dir, "commit", "-m", "Fix SonarQube findings for old_flow (round 1)");
  assert.deepEqual(await resumePublished({ dir, flag: "old_flow" }), {
    published: true, sha, repairs: 0, discarded: ["sample-app/src/flags.mjs"]
  });
  assert.equal(await git(dir, "rev-parse", "HEAD"), sha);
  assert.equal(await git(dir, "status", "--porcelain"), "");
  assert.equal(await git(remote, "rev-parse", "refs/heads/night-shift/old_flow"), sha, "nothing was pushed");
});

test("after a restart, a branch an earlier attempt left on the remote is not this attempt's push", async (context) => {
  const { repo, dir } = await makeRepo(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  await commitAndPush({ dir, flag: "old_flow", message: "Retire feature flag old_flow" });
  await closeWorkspace({ repo, dir });
  // The next attempt starts again from main, with the earlier branch still on the remote.
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await writeFiles(dir, { "sample-app/src/new.mjs": "export const x = 1;\n" });
  const head = await git(dir, "rev-parse", "HEAD");
  assert.deepEqual(await resumePublished({ dir, flag: "old_flow" }), notPublished);
  assert.equal(await git(dir, "rev-parse", "HEAD"), head);
  assert.equal(await git(dir, "status", "--porcelain"), "?? sample-app/src/new.mjs");
});

/** A clone of the remote made with `--single-branch --branch main`: git keeps no `origin/night-shift/...` refs there. */
async function singleBranchClone(context) {
  const made = await makeRepo(context);
  const repo = join(made.root, "single");
  await git(made.root, "clone", "--single-branch", "--branch", "main", made.remote, repo);
  assert.equal(await git(repo, "config", "remote.origin.fetch"), "+refs/heads/main:refs/remotes/origin/main");
  return { ...made, repo, dir: join(made.root, "single-work") };
}

const remoteSha = async (remote, branch = "night-shift/old_flow") => git(remote, "rev-parse", `refs/heads/${branch}`);

/** `defaultRun` that also records the git subcommands it ran. */
function recordingRun() {
  const commands = [];
  const run = (cmd, args, options) => {
    commands.push(args[0]);
    return defaultRun(cmd, args, options);
  };
  return { run, commands };
}

test("in a single-branch clone a first push, a repair push and a refresh all reach the remote", async (context) => {
  const { seed, repo, dir, remote } = await singleBranchClone(context);
  const branch = "night-shift/old_flow";
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  const first = await commitAndPush({ dir, flag: "old_flow", message: "Retire feature flag old_flow" });
  assert.equal(await remoteSha(remote), first);

  await writeFiles(dir, { "sample-app/src/flags.mjs": flagsSource({ keep_me: true }) });
  await git(dir, "add", "-A");
  await git(dir, "commit", "-m", "Fix SonarQube findings for old_flow (round 1)");
  // The push commitAndPush used before: without a remote-tracking ref git refuses the lease.
  await assert.rejects(git(dir, "push", "--force-with-lease", "origin", branch), (error) => /stale info/.test(String(error.stderr)));
  assert.equal(await remoteSha(remote), first);
  const repair = await commitAndPush({ dir, flag: "old_flow", message: "unused: already committed", repairBase: first });
  assert.equal(repair, await git(dir, "rev-parse", "HEAD"));
  assert.notEqual(repair, first);
  assert.equal(await remoteSha(remote), repair);

  await writeFiles(seed, { "README.md": "# demo, moved on\n" });
  await git(seed, "commit", "-am", "main moves");
  await git(seed, "push", "origin", "main");
  const refreshed = await refreshBranch({ dir, sha: repair, branch });
  assert.equal(refreshed.ok, true);
  assert.equal(refreshed.merged, true);
  assert.equal(await remoteSha(remote), refreshed.sha);

  // Run again, as after a restart once the push went through: the remote already is at HEAD, nothing is pushed.
  const { run, commands } = recordingRun();
  const again = await refreshBranch({ dir, sha: repair, branch, run });
  assert.deepEqual({ ok: again.ok, sha: again.sha, merged: again.merged }, { ok: true, sha: refreshed.sha, merged: false });
  assert.ok(!commands.includes("push"), `no push: ${commands.join(" ")}`);
  assert.equal(await remoteSha(remote), refreshed.sha);
});

test("a repair push to a branch somebody else moved or deleted throws BRANCH_MOVED and leaves the remote alone", async (context) => {
  const { seed, repo, dir, remote } = await singleBranchClone(context);
  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  const first = await commitAndPush({ dir, flag: "old_flow", message: "Retire feature flag old_flow" });
  await writeFiles(seed, { "README.md": "# somebody else\n" });
  await git(seed, "commit", "-am", "somebody else");
  await git(seed, "push", "--force", "origin", "HEAD:refs/heads/night-shift/old_flow");
  const theirs = await remoteSha(remote);

  await writeFiles(dir, { "sample-app/src/flags.mjs": flagsSource({ keep_me: true }) });
  const repair = () => commitAndPush({ dir, flag: "old_flow", message: "Fix (round 1)", repairBase: first });
  await assert.rejects(repair, {
    code: "BRANCH_MOVED",
    message: new RegExp(`night-shift/old_flow.*${theirs.slice(0, 7)}.*${first.slice(0, 7)}`)
  });
  assert.equal(await remoteSha(remote), theirs);

  await git(seed, "push", "origin", ":refs/heads/night-shift/old_flow");
  await assert.rejects(repair, { code: "BRANCH_MOVED", message: new RegExp(`none.*${first.slice(0, 7)}`) });
  assert.equal(await git(remote, "branch", "--list", "night-shift/old_flow"), "");

  // refreshBranch expects the commit that passed the checks on the remote, too.
  await git(seed, "push", "origin", "HEAD:refs/heads/night-shift/old_flow");
  await assert.rejects(refreshBranch({ dir, sha: first, branch: "night-shift/old_flow" }), { code: "BRANCH_MOVED" });
  assert.equal(await remoteSha(remote), theirs);
});

test("in a single-branch clone a first push still replaces a branch an earlier attempt left behind", async (context) => {
  const { seed, repo, dir, remote } = await singleBranchClone(context);
  await writeFiles(seed, { "README.md": "# an earlier attempt\n" });
  await git(seed, "commit", "-am", "an earlier attempt");
  await git(seed, "push", "origin", "HEAD:refs/heads/night-shift/old_flow");
  const leftover = await remoteSha(remote);

  await openWorkspace({ repo, dir, flag: "old_flow" });
  await removeOldFlow(dir);
  const sha = await commitAndPush({ dir, flag: "old_flow", message: "Retire feature flag old_flow" });
  assert.notEqual(sha, leftover);
  assert.equal(await remoteSha(remote), sha);
  assert.equal(await git(remote, "rev-parse", "refs/heads/main"), await git(repo, "rev-parse", "origin/main"), "main is untouched");
});

/** A git stand-in for updateLocalMain: records every call and answers `worktree list` with `porcelain`. */
function fakeGit(porcelain, failOn) {
  const calls = [];
  const run = async (_cmd, args, { cwd }) => {
    calls.push([cwd, args.join(" ")]);
    if (args[0] === failOn) throw Object.assign(new Error("failed"), { stderr: "fatal: Not possible to fast-forward" });
    if (args[0] === "worktree") return { stdout: porcelain };
    return { stdout: args[0] === "rev-parse" ? "abc123\n" : "" };
  };
  return { calls, run };
}

test("updating local main fast-forwards it from origin without switching any branch", async () => {
  const held = fakeGit("worktree /repo\nHEAD 1\nbranch refs/heads/main\n\nworktree /work\nHEAD 2\nbranch refs/heads/night-shift/x\n");
  assert.deepEqual(await updateLocalMain({ repo: "/repo", run: held.run }), { updated: true, sha: "abc123" });
  assert.deepEqual(held.calls.map(([, args]) => args), [
    "fetch origin", "worktree list --porcelain", "merge --ff-only origin/main", "rev-parse main"
  ]);

  const free = fakeGit("worktree /repo\nHEAD 1\nbranch refs/heads/develop\n");
  await updateLocalMain({ repo: "/repo", run: free.run });
  assert.equal(free.calls[2][1], "fetch . refs/remotes/origin/main:refs/heads/main");
  for (const { calls } of [held, free]) assert.ok(calls.every(([, args]) => !/^(checkout|switch|push|reset)\b/.test(args)));

  const diverged = fakeGit("worktree /repo\nbranch refs/heads/main\n", "merge");
  const result = await updateLocalMain({ repo: "/repo", run: diverged.run });
  assert.equal(result.updated, false);
  assert.match(result.reason, /fast-forward/);
});
