import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { compareCodeUnits } from "./compare.mjs";
import {
  CONFIG, inScope, reviewReasons, scopeLabel, searchPaths, searchPathspecs, stripTrailingSlashes, testFileFilter
} from "./crew-config.mjs";

const execute = promisify(execFile);
const flagPattern = /^[a-zA-Z][a-zA-Z0-9_-]*$/;
const outputLimit = 4000;

/** Runs a program without a shell. Rejects on a non-zero exit with `stdout`/`stderr` on the error. */
export function defaultRun(cmd, args, { cwd, env, timeout } = {}) {
  return execute(cmd, args, {
    cwd, env, timeout, windowsHide: true, maxBuffer: 64 * 1024 * 1024
  });
}

export function branchFor(flag) {
  if (typeof flag !== "string" || !flagPattern.test(flag)) {
    throw new TypeError(`Invalid flag name: ${flag}`);
  }
  return `night-shift/${flag}`;
}

async function git(run, cwd, args) {
  const { stdout } = await run("git", args, { cwd });
  return String(stdout);
}

function lines(text) {
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function errorText(error) {
  const text = [error?.stdout, error?.stderr].filter(Boolean).join("\n").trim();
  return text || error?.message || String(error);
}

function lastChars(text, limit = outputLimit) {
  return text.length > limit ? text.slice(-limit) : text;
}

/**
 * Whether `error` from `run` says the process could not be started, so that no test ran: a spawn error such as
 * ENAMETOOLONG, E2BIG or ENOENT (a string code that is not one of Node's ERR_ codes, e.g. a full output buffer).
 * A process that ran and exited non-zero (numeric code) or was killed on timeout did start.
 */
function failedToStart(error) {
  if (!error || error.killed === true) return false;
  if (typeof error.syscall === "string" && error.syscall.startsWith("spawn")) return true;
  return typeof error.code === "string" && !error.code.startsWith("ERR_");
}

/** The names of the failed tests in `node --test` TAP output, from its `not ok <n> - <name>` lines, indented or not. */
function failedTestNames(output) {
  const names = output.split(/[\n\r\u2028\u2029]/)
    .map((line) => /^not ok \d+ - (.+)$/.exec(line.trimStart())?.[1].trim())
    .filter((name) => name !== undefined);
  return [...new Set(names)];
}

async function canonicalPath(path) {
  let full = resolve(path);
  try {
    full = await realpath(full);
  } catch {
    // A worktree directory that was deleted by hand still has a registered path.
  }
  return process.platform === "win32" ? full.toLowerCase() : full;
}

/** Every registered worktree as `{ path, locked }`: `locked` is the lock's reason ("" without one), null when not locked. */
async function registeredWorktrees(run, repo) {
  const output = await git(run, repo, ["worktree", "list", "--porcelain"]);
  const blocks = output.split(/\r?\n[ \t]*\r?\n/).map(lines).filter((block) => block.length > 0);
  return Promise.all(blocks.flatMap((block) => {
    const head = block.find((line) => line.startsWith("worktree "));
    if (head === undefined) return [];
    const lock = block.find((line) => line === "locked" || line.startsWith("locked "));
    const locked = lock === undefined ? null : lock.slice("locked".length).trim();
    return [canonicalPath(head.slice("worktree ".length)).then((path) => ({ path, locked }))];
  }));
}

/**
 * Creates (or, after a restart, reuses) the worktree for one flag on branch
 * `night-shift/<flag>`, started from `<remote>/<base>`.
 */
/**
 * Removes the worktree's `index.lock` left by a git command that was killed mid-write. Safe only because the
 * crew holds the shift lock and is the one process that uses its worktrees, and runs one git command at a time
 * in each: a lock found before one of its own git writes cannot belong to a live process. Returns true when one
 * was removed.
 */
export async function clearStaleIndexLock({ dir, run = defaultRun }) {
  const gitDir = (await git(run, dir, ["rev-parse", "--absolute-git-dir"])).trim();
  const lock = join(gitDir, "index.lock");
  if (!existsSync(lock)) return false;
  await rm(lock, { force: true });
  return true;
}

export async function openWorkspace({ repo, dir, flag, remote = "origin", base = "main", run = defaultRun }) {
  const branch = branchFor(flag);
  await git(run, repo, ["fetch", remote]);
  await git(run, repo, ["worktree", "prune"]);
  const target = await canonicalPath(dir);
  const registered = (await registeredWorktrees(run, repo)).find((worktree) => worktree.path === target);
  let rebuilt = false;
  if (registered?.locked === "initializing") {
    // git holds this lock until the checkout is complete: the worktree was never finished and holds no work.
    await git(run, repo, ["worktree", "remove", "--force", "--force", dir]);
    await rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    await git(run, repo, ["worktree", "prune"]);
    rebuilt = true;
  } else if (registered) {
    const current = (await git(run, dir, ["rev-parse", "--abbrev-ref", "HEAD"])).trim();
    if (current !== branch) {
      throw new Error(`Worktree ${dir} is on ${current}, expected ${branch}`);
    }
    const clearedLock = await clearStaleIndexLock({ dir, run });
    return { dir, branch, reused: true, ...(clearedLock ? { clearedLock } : {}) };
  }
  await git(run, repo, ["worktree", "add", "-B", branch, dir, `${remote}/${base}`]);
  return { dir, branch, reused: false, ...(rebuilt ? { rebuilt } : {}) };
}

const namedFilesLimit = 10;

/** `a.js, b.js` for up to 10 files, else the first 10 and ` and <n> more`. */
function nameFiles(files) {
  if (files.length <= namedFilesLimit) return files.join(", ");
  return `${files.slice(0, namedFilesLimit).join(", ")} and ${files.length - namedFilesLimit} more`;
}

/** The files under `path`, which may itself be a file; none when it does not exist. */
async function listFiles(path) {
  let entries;
  try {
    if ((await stat(path)).isFile()) return [path];
    entries = await readdir(path, { withFileTypes: true, recursive: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath ?? entry.path, entry.name));
}

/** Every file the flag is searched in (src, test and `app.alsoSearch`), except the approvals file. */
async function readSources(dir, config) {
  const names = new Set();
  for (const path of searchPaths(config)) {
    for (const file of await listFiles(join(dir, ...path.split("/")))) names.add(relative(dir, file).split(sep).join("/"));
  }
  names.delete(config.app.approvals);
  return Promise.all([...names].map(async (file) => ({ file, text: await readFile(join(dir, ...file.split("/")), "utf8") })));
}

async function flagsAtBase(run, dir, mergeBase, config) {
  let names;
  try {
    const approvals = JSON.parse(await git(run, dir, ["show", `${mergeBase}:${config.app.approvals}`]));
    names = (approvals.flags ?? []).map((entry) => entry?.name).filter((name) => typeof name === "string" && name);
  } catch {
    return [];
  }
  if (names.length === 0) return [];
  const patterns = names.flatMap((name) => ["-e", name]);
  try {
    const output = await git(run, dir, [
      "grep", "-o", "-h", "-F", ...patterns, mergeBase, "--", ...searchPathspecs(config)
    ]);
    const found = new Set(lines(output));
    return names.filter((name) => found.has(name));
  } catch (error) {
    if (error.code === 1) return [];
    throw error;
  }
}

/** The merge base with `<remote>/<base>` and every file changed since then, tracked or new, sorted. */
async function changesSince({ dir, base, remote, run }) {
  const mergeBase = (await git(run, dir, ["merge-base", "HEAD", `${remote}/${base}`])).trim();
  const tracked = lines(await git(run, dir, ["-c", "core.quotepath=false", "diff", "--name-only", "--no-renames", mergeBase]));
  const untracked = lines(await git(run, dir, ["-c", "core.quotepath=false", "ls-files", "--others", "--exclude-standard"]));
  return { mergeBase, changedFiles: [...new Set([...tracked, ...untracked])].sort(compareCodeUnits) };
}

/**
 * The scope of a SonarQube janitor change: it must change something, and only `file` (a file under the
 * app's src folder) and files under its test folder. There is no flag rule: the janitor leaves flags alone.
 */
export async function checkJanitorScope({ dir, file, base = "main", remote = "origin", run = defaultRun, config = CONFIG }) {
  const { src, test } = config.app;
  if (typeof file !== "string" || !file.startsWith(`${src}/`) || file.includes("..")) {
    throw new TypeError(`The SonarQube janitor only changes files under ${src}, got ${file}`);
  }
  const { changedFiles } = await changesSince({ dir, base, remote, run });
  const problems = [];
  if (changedFiles.length === 0) problems.push("no files changed");
  const outside = changedFiles.filter((changed) => changed !== file && !changed.startsWith(`${test}/`));
  if (outside.length > 0) problems.push(`changed files other than ${file} and ${test}/: ${nameFiles(outside)}`);
  return { ok: problems.length === 0, changedFiles, problems };
}

/**
 * The change must stay inside the app folder (and `app.alsoSearch`), change something, remove every mention of
 * `flag` from the src and test folders and `app.alsoSearch`, and leave the other flags in place.
 */
export async function checkScope({ dir, flag, base = "main", remote = "origin", run = defaultRun, config = CONFIG }) {
  branchFor(flag);
  const { mergeBase, changedFiles } = await changesSince({ dir, base, remote, run });
  const problems = [];

  if (changedFiles.length === 0) problems.push("no files changed");
  const outside = changedFiles.filter((file) => !inScope(file, config));
  if (outside.length > 0) problems.push(`changed files outside ${scopeLabel(config)}: ${nameFiles(outside)}`);

  const sources = await readSources(dir, config);
  const stillMentioned = sources.filter(({ text }) => text.includes(flag)).map(({ file }) => file);
  if (stillMentioned.length > 0) {
    problems.push(`flag ${flag} still appears in ${nameFiles(stillMentioned)}`);
  }
  for (const other of await flagsAtBase(run, dir, mergeBase, config)) {
    if (other === flag || flag.includes(other)) continue;
    if (!sources.some(({ text }) => text.includes(other))) {
      problems.push(`flag ${other} was removed too, but only ${flag} may go`);
    }
  }
  return { ok: problems.length === 0, changedFiles, problems };
}

/** Folder the behaviour guard writes main's tests to, next to the test folder; never committed. */
export const GUARD_DIR = ".behaviour-guard";

/** `text` with every character a regular expression treats as special escaped, so it matches only itself. */
export function escapeRegExp(text) {
  return String(text).replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
}

/**
 * The regular expression for the tests the guard skips. With `legacyTests` (exact titles the approver listed) it
 * matches those titles and nothing else: a title, alone or after the suite names, to the end of the test's name.
 * Without them it is `(flag <flag>)`, the crew's naming convention for the branch being removed.
 */
export function skipPattern({ flag, legacyTests }) {
  if (!Array.isArray(legacyTests) || legacyTests.length === 0) return `\\(flag ${flag}\\)`;
  return `(?:^|\\s)(?:${legacyTests.map((title) => escapeRegExp(title)).join("|")})$`;
}

/** The guard's command when `commands.guard` is not set: node's own test runner, skipping `{skip}`. */
const DEFAULT_GUARD_COMMAND = Object.freeze({ args: ["--test", "--test-reporter=tap", "--test-skip-pattern={skip}"], env: {} });

/** `command.args` with `{root}` (the target checkout) and `{skip}` (the skip pattern) filled in. */
function commandArgs(command, { repo, skip }) {
  const needRepo = () => {
    if (typeof repo !== "string" || !repo) throw new TypeError("a command with {root} needs the checkout that holds node_modules");
    return repo;
  };
  return command.args.map((arg) => arg.replaceAll("{root}", needRepo).replaceAll("{skip}", () => skip ?? ""));
}

/**
 * The behaviour guard: main's own tests, unedited, must still pass on the change. Every file of `testDir` as
 * it is at the merge base is written to a sibling folder (so its relative imports reach the changed sources) and
 * run with node --test (or `commands.guard`), skipping only the tests named for the branch being removed: the
 * approver's `legacyTests` titles, else `legacy behaviour (flag <flag>)`. A change that edits a test to fit new
 * behaviour, or changes what the kept branch does, fails here even when its own tests pass.
 * `repo` is the checkout that holds node_modules (`{root}`). `keep`, when given, replaces the opening words of the
 * failure's advice ("Keep the <flag> behaviour that stays exactly as it is"). Returns `{ ok, ran, output, problems }`.
 */
export async function behaviourGuard({
  dir, flag, legacyTests, repo, config = CONFIG, testDir = config.app.test, base = "main", remote = "origin",
  run = defaultRun, timeoutMs = 10 * 60_000, keep
}) {
  branchFor(flag);
  if (typeof testDir !== "string" || testDir.includes("..") || testDir.startsWith("/")) throw new TypeError(`bad test folder ${testDir}`);
  const testRoot = stripTrailingSlashes(testDir);
  const mergeBase = (await git(run, dir, ["merge-base", "HEAD", `${remote}/${base}`])).trim();
  const files = lines(await git(run, dir, ["-c", "core.quotepath=false", "ls-tree", "-r", "--name-only", mergeBase, "--", testRoot]));
  const isTest = testFileFilter(config);
  const tests = files.filter((file) => isTest.test(file));
  if (tests.length === 0) return { ok: true, ran: 0, output: `no tests in ${testRoot} on ${base}`, problems: [] };
  const guard = join(dir, dirname(testRoot), GUARD_DIR);
  await rm(guard, { recursive: true, force: true });
  try {
    for (const file of files) {
      const target = join(guard, relative(testRoot, file));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, await git(run, dir, ["show", `${mergeBase}:${file}`]));
    }
    const command = config.commands.guard ?? DEFAULT_GUARD_COMMAND;
    const env = { ...testEnv(), ...command.env };
    const args = [
      ...commandArgs(command, { repo, skip: skipPattern({ flag, legacyTests }) }),
      // Relative to `dir` (the working directory), with forward slashes: absolute paths overflow the command line on Windows.
      ...tests.map((file) => relative(dir, join(guard, relative(testRoot, file))).split(sep).join("/"))
    ];
    try {
      const { stdout, stderr } = await run(process.execPath, args, { cwd: dir, env, timeout: timeoutMs });
      return { ok: true, ran: tests.length, output: lastChars(`${stdout ?? ""}${stderr ?? ""}`.trim()), problems: [] };
    } catch (error) {
      if (failedToStart(error)) {
        const reason = lastChars(String(error?.message || error?.code || error));
        return { ok: false, ran: 0, output: reason, problems: [`behaviour guard could not run: ${reason}`] };
      }
      const text = errorText(error);
      const output = lastChars(text);
      // The names come from the whole text: `output` is cut to its last characters, and an early failure would be lost.
      const failed = failedTestNames(text).slice(0, 5);
      return {
        ok: false, ran: tests.length, output,
        problems: [`behaviour guard: ${base}'s own tests fail on this change${failed.length ? ` (${failed.join("; ")})` : ""}. ` +
          `${keep ?? `Keep the ${flag} behaviour that stays exactly as it is`}, and do not edit tests to fit a new behaviour`]
      };
    }
  } finally {
    await rm(guard, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}

/**
 * How to start npm without a shell: through this Node binary and npm's own CLI script when it can be found
 * (`npm_execpath` under npm, or the npm bundled next to Node), else the `npm` program itself.
 */
export function npmCommand({ env = process.env, execPath = process.execPath, platform = process.platform, exists = existsSync } = {}) {
  const nodeDir = dirname(execPath);
  const candidates = [
    env.npm_execpath,
    join(nodeDir, "node_modules", "npm", "bin", "npm-cli.js"),
    join(nodeDir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js")
  ];
  const script = candidates.find((path) => typeof path === "string" && /npm-cli\.c?js$/i.test(path) && exists(path));
  if (script) return { cmd: execPath, args: [script] };
  return { cmd: platform === "win32" ? "npm.cmd" : "npm", args: [] };
}

/** Variables that could write to GitHub: the change's own tests must not see them. */
const githubTokenPattern = /^(GITHUB_TOKEN|GH_TOKEN)$/i;

/**
 * The environment the change's own tests get: the host's, without an outer npm's settings (npm_config_local_prefix
 * and the like, set when the crew itself runs under npm, would point npm at the wrong package), node:test's
 * context (it would break the inner test run) and the GitHub tokens.
 */
function testEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^npm_/i.test(key) || key.toUpperCase() === "NODE_TEST_CONTEXT" || githubTokenPattern.test(key)) continue;
    env[key] = value;
  }
  return env;
}

/**
 * Runs the repository's whole test suite in the worktree, not only the app's tests, so a change that breaks any
 * test fails here before CI sees it: `npm test`, or `commands.test` run with this Node binary and no shell, where
 * `{root}` in an argument is `repo`, the checkout that holds node_modules.
 */
export async function runTests({ dir, repo, config = CONFIG, timeoutMs = 10 * 60_000, run = defaultRun }) {
  const custom = config.commands.test;
  const env = testEnv();
  let program;
  if (custom) {
    Object.assign(env, custom.env);
    program = { cmd: process.execPath, args: commandArgs(custom, { repo }) };
  } else {
    Object.assign(env, { npm_config_update_notifier: "false", npm_config_fund: "false", npm_config_audit: "false" });
    const npm = npmCommand();
    program = { cmd: npm.cmd, args: [...npm.args, "test"] };
  }
  try {
    const { stdout, stderr } = await run(program.cmd, program.args, {
      cwd: dir, env, timeout: timeoutMs
    });
    return { ok: true, output: lastChars(`${stdout ?? ""}${stderr ?? ""}`.trim()) };
  } catch (error) {
    return { ok: false, output: lastChars(errorText(error)) };
  }
}

/** The paths to stage: the app folder, and each `app.alsoSearch` entry that exists or is tracked (git refuses others). */
async function stagePaths(run, dir, config) {
  const paths = [config.app.root];
  for (const path of config.app.alsoSearch) {
    const present = existsSync(join(dir, ...path.split("/"))) || (await git(run, dir, ["ls-files", "--", path])).trim() !== "";
    if (present) paths.push(path);
  }
  return paths;
}

/** The commit `refs/heads/<branch>` holds on `remote` (`git ls-remote`), or null when it has none. */
async function remoteBranchSha(run, dir, remote, branch) {
  const ref = `refs/heads/${branch}`;
  const listed = lines(await git(run, dir, ["ls-remote", "--heads", remote, ref]))
    .map((line) => line.split(/\s+/))
    .find(([, name]) => name === ref);
  return listed ? listed[0] : null;
}

const short = (sha) => (sha ? sha.slice(0, 7) : "none");

/**
 * Pushes HEAD of `dir` to `refs/heads/<branch>` on `remote` without relying on a remote-tracking ref (a clone made
 * with `--single-branch` keeps none for the flag branch, so a plain `--force-with-lease` would refuse with
 * "stale info"). The lease is the commit `git ls-remote` reports, or none when the branch does not exist. Nothing is
 * pushed when the remote already is at HEAD. With `expected` (the commit the caller last pushed), a branch that holds
 * another commit, or was deleted, throws an `Error` with `code = "BRANCH_MOVED"`: somebody else changed it, and
 * nothing is overwritten. Returns `{ pushed }`.
 */
async function pushHead({ run, dir, remote, branch, expected }) {
  const head = (await git(run, dir, ["rev-parse", "HEAD"])).trim();
  const current = await remoteBranchSha(run, dir, remote, branch);
  if (current === head) return { pushed: false };
  if (expected !== undefined && current !== expected) {
    const error = new Error(`Human review required: ${branch} on ${remote} is at ${short(current)}, not at ${short(expected)} that Night Shift pushed last; somebody else changed the branch, so nothing was pushed`);
    error.code = "BRANCH_MOVED";
    throw error;
  }
  await git(run, dir, ["push", `--force-with-lease=refs/heads/${branch}:${current ?? ""}`, remote, `HEAD:refs/heads/${branch}`]);
  return { pushed: true };
}

/**
 * Commits the app's changes (and `app.alsoSearch`) and pushes the flag branch with an explicit lease (`pushHead`).
 * A first push (no `repairBase`) may replace a branch an earlier attempt left behind; a repair push expects the
 * remote branch at `repairBase` and throws `BRANCH_MOVED` otherwise. Returns the commit sha.
 */
export async function commitAndPush({ dir, flag, message, repairBase, remote = "origin", run = defaultRun, config = CONFIG }) {
  const branch = branchFor(flag);
  await clearStaleIndexLock({ dir, run });
  await git(run, dir, ["add", "-A", "--", ...await stagePaths(run, dir, config)]);
  // Compare exactly what would ship, including new files and any local commits by the worker.
  // The commit the repair starts from, resolved before the commit below can move a symbolic name such as HEAD.
  const expected = repairBase === undefined ? undefined : (await git(run, dir, ["rev-parse", "--verify", `${repairBase}^{commit}`])).trim();
  if (repairBase !== undefined) {
    const paths = lines(await git(run, dir, ["diff", "--cached", "--name-only", "--no-renames", repairBase, "--", config.app.test]));
    if (paths.length) {
      const error = new Error("Human review required: repair changed tests since " + repairBase + ": " + paths.join(", "));
      error.code = "REPAIR_CHANGED_TESTS";
      throw error;
    }
  }
  let staged = false;
  try {
    await git(run, dir, ["diff", "--cached", "--quiet"]);
  } catch (error) {
    if (error.code !== 1) throw error;
    staged = true;
  }
  if (staged) await git(run, dir, ["commit", "-m", message]);
  await pushHead({ run, dir, remote, branch, expected });
  return (await git(run, dir, ["rev-parse", "HEAD"])).trim();
}

const repairSubject = /\(round \d+\)$/;

/**
 * After a restart of the publish step: whether this attempt already pushed the flag branch. Answers
 * `{ published: false, repairs: 0, discarded: [] }` and changes nothing when `<remote>/<branch>` does not exist, or
 * holds a commit that is not HEAD or one of its ancestors (a branch an earlier attempt or shift left behind), or one
 * already on `<remote>/<base>`. Otherwise every change in the worktree since the pushed commit belongs to a repair that
 * never passed its checks: it is discarded (reset to the pushed commit, also when HEAD is ahead of it, and
 * `git clean -fd`) and its files are named in `discarded`. `repairs` counts the commits in `<remote>/<base>..<sha>`
 * whose subject ends in `(round <n>)`. Returns `{ published: true, sha, repairs, discarded }`.
 */
export async function resumePublished({ dir, flag, remote = "origin", base = "main", run = defaultRun }) {
  const branch = branchFor(flag);
  const none = { published: false, repairs: 0, discarded: [] };
  await git(run, dir, ["fetch", remote]);
  const sha = await remoteBranchSha(run, dir, remote, branch);
  if (!sha) return none;
  const contains = async (ancestor, of) => {
    try {
      await git(run, dir, ["merge-base", "--is-ancestor", ancestor, of]);
      return true;
    } catch {
      return false;
    }
  };
  const head = (await git(run, dir, ["rev-parse", "HEAD"])).trim();
  if (head !== sha && !(await contains(sha, head))) return none;
  if (await contains(sha, `${remote}/${base}`)) return none;
  const changed = [
    ...lines(await git(run, dir, ["diff", "--name-only", "--no-renames", sha])),
    ...lines(await git(run, dir, ["ls-files", "--others", "--exclude-standard"]))
  ];
  const discarded = [...new Set(changed)].sort(compareCodeUnits);
  if (head !== sha || discarded.length > 0) {
    await clearStaleIndexLock({ dir, run });
    await git(run, dir, ["reset", "--hard", sha]);
    await git(run, dir, ["clean", "-fd"]);
  }
  const subjects = lines(await git(run, dir, ["log", "--format=%s", `${remote}/${base}..${sha}`]));
  const repairs = subjects.filter((subject) => repairSubject.test(subject)).length;
  return { published: true, sha, repairs, discarded };
}

/** The worktree that has `branch` checked out, or null. */
async function worktreeOn(run, repo, branch) {
  let worktree = null;
  for (const line of lines(await git(run, repo, ["worktree", "list", "--porcelain"]))) {
    if (line.startsWith("worktree ")) worktree = line.slice("worktree ".length);
    else if (line === `branch refs/heads/${branch}`) return worktree;
  }
  return null;
}

/**
 * Fast-forwards the local `<base>` from `<remote>`, after a pull request was merged on GitHub. It never switches
 * branches: the worktree that has `<base>` checked out is fast-forwarded in place, else only the branch moves.
 * The merge already happened, so a failure is reported (`{ updated: false, reason }`), never thrown.
 */
export async function updateLocalMain({ repo, remote = "origin", base = "main", run = defaultRun }) {
  try {
    await git(run, repo, ["fetch", remote]);
    const holder = await worktreeOn(run, repo, base);
    if (holder) await git(run, holder, ["merge", "--ff-only", `${remote}/${base}`]);
    else await git(run, repo, ["fetch", ".", `refs/remotes/${remote}/${base}:refs/heads/${base}`]);
    return { updated: true, sha: (await git(run, repo, ["rev-parse", base])).trim() };
  } catch (error) {
    return { updated: false, reason: lastChars(errorText(error), 1000) };
  }
}

export async function closeWorkspace({ repo, dir, run = defaultRun }) {
  await git(run, repo, ["worktree", "remove", "--force", dir]);
  await git(run, repo, ["worktree", "prune"]);
  return { removed: true };
}

/** `git diff --numstat` of the change at `sha` against where it left `<remote>/<base>`, and the files it deletes. */
async function changeStats(run, dir, sha, remote, base) {
  const mergeBase = (await git(run, dir, ["merge-base", sha, `${remote}/${base}`])).trim();
  const numstat = lines(await git(run, dir, ["-c", "core.quotepath=false", "diff", "--numstat", "--no-renames", mergeBase, sha]))
    .map((line) => {
      const [added, deleted, ...path] = line.split(/\s+/);
      return { added: Number(added) || 0, deleted: Number(deleted) || 0, path: path.join(" ") };
    });
  const deletedPaths = lines(await git(run, dir, ["-c", "core.quotepath=false", "diff", "--name-only", "--diff-filter=D", "--no-renames", mergeBase, sha]));
  return { numstat, deletedPaths };
}

/**
 * Whether the change at `sha` needs a person before it merges (the rules in night-shift.config.json):
 * `{ needsReview, reasons, files, lines }`.
 */
export async function assessRisk({ dir, sha, remote = "origin", base = "main", run = defaultRun, review = CONFIG.review }) {
  const stats = await changeStats(run, dir, sha, remote, base);
  const reasons = reviewReasons(stats, review);
  const changed = stats.numstat.reduce((sum, row) => sum + row.added + row.deleted, 0);
  return { needsReview: reasons.length > 0, reasons, files: stats.numstat.length, lines: changed };
}

/** How many commits `<remote>/<base>` has that `sha` does not contain, after a fetch: `{ behindBy, mainSha }`. */
export async function baseFreshness({ dir, sha, remote = "origin", base = "main", run = defaultRun }) {
  await git(run, dir, ["fetch", remote, base]);
  const mainSha = (await git(run, dir, ["rev-parse", `${remote}/${base}`])).trim();
  const behindBy = Number((await git(run, dir, ["rev-list", "--count", `${sha}..${mainSha}`])).trim());
  if (!Number.isInteger(behindBy)) throw new Error(`could not count the commits between ${sha} and ${base}`);
  return { behindBy, mainSha };
}

/**
 * Brings the flag branch checked out in `dir` up to date with `<remote>/<base>` by a merge commit (never a
 * rebase: the commit that passed the checks stays in the history) and pushes it. A conflict aborts the merge and
 * returns `{ ok: false, reason }`; nothing is pushed. When a kill cut off an earlier refresh after the merge,
 * the merge commit already in HEAD is pushed again; when the remote already is at HEAD, nothing is pushed. The push
 * (`pushHead`) expects the remote branch at `sha` and throws `BRANCH_MOVED` when somebody else changed it.
 * Returns `{ ok, sha, mainSha, merged }`.
 */
export async function refreshBranch({ dir, sha, branch, push = true, remote = "origin", base = "main", run = defaultRun }) {
  await git(run, dir, ["fetch", remote, base]);
  const mainSha = (await git(run, dir, ["rev-parse", `${remote}/${base}`])).trim();
  const head = (await git(run, dir, ["rev-parse", "HEAD"])).trim();
  const contains = async (ancestor, of) => {
    try {
      await git(run, dir, ["merge-base", "--is-ancestor", ancestor, of]);
      return true;
    } catch {
      return false;
    }
  };
  if (head !== sha && !(await contains(sha, head))) {
    return { ok: false, reason: `the worktree is at ${head.slice(0, 7)}, not at the checked commit ${sha.slice(0, 7)} or after it` };
  }
  let merged = false;
  await clearStaleIndexLock({ dir, run });
  if (!(await contains(mainSha, head))) {
    try {
      await git(run, dir, ["merge", "--no-ff", "--no-edit", "-m", `Night Shift: bring ${branch} up to date with ${base} (${mainSha.slice(0, 7)})`, `${remote}/${base}`]);
      merged = true;
    } catch (error) {
      await git(run, dir, ["merge", "--abort"]).catch(() => {});
      return { ok: false, reason: `merging the latest ${base} (${mainSha.slice(0, 7)}) into ${branch} conflicts: ${lastChars(errorText(error), 300)}` };
    }
  }
  if (push) await pushHead({ run, dir, remote, branch, expected: sha });
  return { ok: true, sha: (await git(run, dir, ["rev-parse", "HEAD"])).trim(), mainSha, merged };
}
