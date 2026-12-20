import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { resolveRunDirectory } from "../src/run-directory.mjs";

test("a run ID stays below the regular runs directory", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-directory-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  const root = join(directory, "runs");
  assert.equal(await resolveRunDirectory("runs/shift-01", root), join(await realpath(root), "shift-01"));
  const outside = join(directory, "outside");
  await mkdir(outside);
  await symlink(outside, join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(resolveRunDirectory("runs/linked", root), /regular directories/);
  for (const value of ["runs/../../outside", "runs/..", outside, "runs/name/subdir"]) {
    await assert.rejects(resolveRunDirectory(value, root), /shift-id/);
  }
});
