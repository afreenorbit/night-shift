import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, readFile, realpath } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { compareCodeUnits } from "./compare.mjs";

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

async function canonicalPath(path) {
  let full = resolve(path);
  try {
    full = await realpath(full);
  } catch {
    // A worktree directory that was deleted by hand still has a registered path.
  }
  return process.platform === "win32" ? full.toLowerCase() : full;
}

async function registeredWorktrees(run, repo) {
  const output = await git(run, repo, ["worktree", "list", "--porcelain"]);
  return Promise.all(lines(output)
    .filter((line) => line.startsWith("worktree "))
    .map((line) => canonicalPath(line.slice("worktree ".length))));
}

/**
 * Creates (or, after a restart, reuses) the worktree for one flag on branch
 * `night-shift/<flag>`, started from `<remote>/<base>`.
 */
export async function openWorkspace({ repo, dir, flag, remote = "origin", base = "main", run = defaultRun }) {
  const branch = branchFor(flag);
  await git(run, repo, ["fetch", remote]);
  await git(run, repo, ["worktree", "prune"]);
  const target = await canonicalPath(dir);
  if ((await registeredWorktrees(run, repo)).includes(target)) {
    const current = (await git(run, dir, ["rev-parse", "--abbrev-ref", "HEAD"])).trim();
    if (current !== branch) {
      throw new Error(`Worktree ${dir} is on ${current}, expected ${branch}`);
    }
    return { dir, branch, reused: true };
  }
  await git(run, repo, ["worktree", "add", "-B", branch, dir, `${remote}/${base}`]);
  return { dir, branch, reused: false };
}

async function listFiles(root) {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true, recursive: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath ?? entry.path, entry.name));
}

async function readSources(dir) {
  const files = [
    ...await listFiles(join(dir, "sample-app", "src")),
    ...await listFiles(join(dir, "sample-app", "test"))
  ];
  return Promise.all(files.map(async (file) => ({
    file: relative(dir, file).split(sep).join("/"),
    text: await readFile(file, "utf8")
  })));
}

async function flagsAtBase(run, dir, mergeBase) {
  let names;
  try {
    const approvals = JSON.parse(await git(run, dir, ["show", `${mergeBase}:sample-app/flags/approvals.json`]));
    names = (approvals.flags ?? []).map((entry) => entry?.name).filter((name) => typeof name === "string" && name);
  } catch {
    return [];
  }
  if (names.length === 0) return [];
  const patterns = names.flatMap((name) => ["-e", name]);
  try {
    const output = await git(run, dir, [
      "grep", "-o", "-h", "-F", ...patterns, mergeBase, "--", "sample-app/src", "sample-app/test"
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
 * The scope of a SonarQube janitor change: it must change something, and only `file` (a sample-app/src
 * file) and files under sample-app/test/. There is no flag rule: the janitor leaves flags alone.
 */
export async function checkJanitorScope({ dir, file, base = "main", remote = "origin", run = defaultRun }) {
  if (typeof file !== "string" || !file.startsWith("sample-app/src/") || file.includes("..")) {
    throw new TypeError(`The SonarQube janitor only changes files under sample-app/src, got ${file}`);
  }
  const { changedFiles } = await changesSince({ dir, base, remote, run });
  const problems = [];
  if (changedFiles.length === 0) problems.push("no files changed");
  const outside = changedFiles.filter((changed) => changed !== file && !changed.startsWith("sample-app/test/"));
  if (outside.length > 0) problems.push(`changed files other than ${file} and sample-app/test/: ${outside.join(", ")}`);
  return { ok: problems.length === 0, changedFiles, problems };
}

/**
 * The change must stay inside sample-app/, change something, remove every mention of
 * `flag` from sample-app/src and sample-app/test, and leave the other flags in place.
 */
export async function checkScope({ dir, flag, base = "main", remote = "origin", run = defaultRun }) {
  branchFor(flag);
  const { mergeBase, changedFiles } = await changesSince({ dir, base, remote, run });
  const problems = [];

  if (changedFiles.length === 0) problems.push("no files changed");
  const outside = changedFiles.filter((file) => !file.startsWith("sample-app/"));
  if (outside.length > 0) problems.push(`changed files outside sample-app/: ${outside.join(", ")}`);

  const sources = await readSources(dir);
  const stillMentioned = sources.filter(({ text }) => text.includes(flag)).map(({ file }) => file);
  if (stillMentioned.length > 0) {
    problems.push(`flag ${flag} still appears in ${stillMentioned.join(", ")}`);
  }
  for (const other of await flagsAtBase(run, dir, mergeBase)) {
    if (other === flag || flag.includes(other)) continue;
    if (!sources.some(({ text }) => text.includes(other))) {
      problems.push(`flag ${other} was removed too, but only ${flag} may go`);
    }
  }
  return { ok: problems.length === 0, changedFiles, problems };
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

/**
 * Runs the repository's whole test suite (`npm test`) in the worktree, not only the sample-app tests, so a
 * change that breaks any test fails here before CI sees it.
 */
export async function runTests({ dir, timeoutMs = 10 * 60_000, run = defaultRun }) {
  // An outer npm's settings (npm_config_local_prefix and the like, set when the crew itself runs under npm)
  // would point npm at the wrong package, and node:test's context would break the inner test run.
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^npm_/i.test(key) || key.toUpperCase() === "NODE_TEST_CONTEXT") continue;
    env[key] = value;
  }
  Object.assign(env, { npm_config_update_notifier: "false", npm_config_fund: "false", npm_config_audit: "false" });
  const npm = npmCommand();
  try {
    const { stdout, stderr } = await run(npm.cmd, [...npm.args, "test"], {
      cwd: dir, env, timeout: timeoutMs
    });
    return { ok: true, output: lastChars(`${stdout ?? ""}${stderr ?? ""}`.trim()) };
  } catch (error) {
    return { ok: false, output: lastChars(errorText(error)) };
  }
}

/** Commits the sample-app/ changes and force-pushes (with lease) the flag branch. Returns the commit sha. */
export async function commitAndPush({ dir, flag, message, remote = "origin", run = defaultRun }) {
  const branch = branchFor(flag);
  await git(run, dir, ["add", "-A", "--", "sample-app"]);
  let staged = false;
  try {
    await git(run, dir, ["diff", "--cached", "--quiet"]);
  } catch (error) {
    if (error.code !== 1) throw error;
    staged = true;
  }
  if (staged) await git(run, dir, ["commit", "-m", message]);
  await git(run, dir, ["push", "--force-with-lease", remote, branch]);
  return (await git(run, dir, ["rev-parse", "HEAD"])).trim();
}

async function mergeAttempt({ dir, remote, base, run, tests }) {
  await git(run, dir, ["fetch", remote]);
  try {
    await git(run, dir, ["rebase", `${remote}/${base}`]);
  } catch (error) {
    await git(run, dir, ["rebase", "--abort"]).catch(() => {});
    return { status: "failed", reason: `rebase onto ${remote}/${base} failed: ${lastChars(errorText(error), 1000)}` };
  }
  const result = await tests({ dir, run });
  if (!result.ok) {
    return { status: "failed", reason: `tests failed after rebasing onto ${remote}/${base}`, output: result.output };
  }
  try {
    await git(run, dir, ["push", remote, `HEAD:${base}`]);
  } catch (error) {
    return { status: "rejected", reason: `push to ${base} was rejected: ${lastChars(errorText(error), 1000)}` };
  }
  return { status: "merged", sha: (await git(run, dir, ["rev-parse", "HEAD"])).trim() };
}

/**
 * Rebases the flag branch onto `<remote>/<base>`, re-runs the tests and pushes it to
 * `<base>` without force. A rejected push (main moved meanwhile) is retried once.
 */
export async function mergeToMain({ dir, remote = "origin", base = "main", run = defaultRun, tests = runTests }) {
  let result;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    result = await mergeAttempt({ dir, remote, base, run, tests });
    if (result.status !== "rejected") return { ...result, attempts: attempt };
  }
  return { status: "failed", reason: result.reason, attempts: 2 };
}

export async function updateLocalMain({ dir, remote = "origin", base = "main", run = defaultRun }) {
  await git(run, dir, ["fetch", remote]);
  try {
    await git(run, dir, ["checkout", base]);
    await git(run, dir, ["pull", remote, base]);
  } catch {
    // ignore if worktree is not on main or checkout fails
  }
  let sha;
  try {
    sha = (await git(run, dir, ["rev-parse", "HEAD"])).trim();
  } catch {
    sha = null;
  }
  return { updated: true, sha };
}

export async function closeWorkspace({ repo, dir, run = defaultRun }) {
  await git(run, repo, ["worktree", "remove", "--force", dir]);
  await git(run, repo, ["worktree", "prune"]);
  return { removed: true };
}
