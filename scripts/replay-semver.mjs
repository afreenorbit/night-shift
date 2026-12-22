// Optional offline control. Read pinned blobs only. No upstream modules or hooks are loaded.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { commitAndPush } from "../src/git-workspace.mjs";

if (!process.argv[2]) throw new Error("Pass the path to a local npm/node-semver clone.");
const upstream = resolve(process.argv[2]);
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" });
const cases = [
  ["9c8692ae05416e9dbe88d95ffe2b80e6964550fe", "classes/range.js", "test/fixtures/range-include.js", "test/fixtures/range-parse.js"],
  ["bea6028694a75e840f48b288ac019e9644cfe6e8", "classes/semver.js", "test/fixtures/increments.js"]
];

async function replay([sha, source, ...tests]) {
  const files = [source, ...tests];
  const paths = git(upstream, "diff", "--name-only", sha + "^", sha).trim().split("\n");
  assert.deepEqual(paths, files);
  const root = await mkdtemp(join(tmpdir(), "crew-replay-"));
  const dir = join(root, "work");
  const remote = join(root, "local.git");
  const flag = "replay";
  const ref = "refs/heads/night-shift/replay";
  const tip = () => git(remote, "rev-parse", ref).trim();
  async function copy(revision, file) {
    const path = join(dir, "sample-app", file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, git(upstream, "show", revision + ":" + file));
  }
  try {
    git(root, "init", "-q", "--bare", remote);
    git(root, "init", "-q", "-b", "night-shift/replay", dir);
    git(dir, "config", "user.name", "Local replay");
    git(dir, "config", "user.email", "replay@example.invalid");
    git(dir, "remote", "add", "origin", remote);
    for (const file of files) await copy(sha + "^", file);
    const repairBase = await commitAndPush({ dir, flag, message: "Parent snapshot" });
    const push = () => commitAndPush({ dir, flag, repairBase, message: "Repair control" });
    for (const file of files) await copy(sha, file);
    await assert.rejects(push, { code: "REPAIR_CHANGED_TESTS" });
    assert.equal(tip(), repairBase);
    console.log(sha, "HELD, local remote unchanged", tests.join(", "));
    for (const file of tests) await copy(sha + "^", file);
    const next = await push();
    assert.notEqual(next, repairBase);
    assert.equal(tip(), next);
    console.log(sha, "ALLOWED, source-only control", source);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}

for (const entry of cases) await replay(entry);
