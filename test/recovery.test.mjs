import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";
import { lastFinishedStep } from "../src/shift.mjs";

const childPath = fileURLToPath(new URL("./helpers/flag-workflow-child.mjs", import.meta.url));

function runChild(directory, mode, kind = "flag") {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const child = spawn(process.execPath, [childPath, directory, mode, kind], { env, windowsHide: true });
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
  const exited = once(child, "exit").then(([code, signal]) => ({ code, signal, stderr }));
  return { child, exited };
}

async function readEvents(directory) {
  try {
    return (await readFile(join(directory, "events.jsonl"), "utf8")).trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function calls(directory) {
  return (await readFile(join(directory, "calls.txt"), "utf8")).trim().split("\n");
}

async function waitForSonarWait(directory, child) {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline && child.exitCode === null) {
    const text = await readFile(join(directory, "calls.txt"), "utf8").catch(() => "");
    if (text.includes("waitForPullRequestAnalysis")) return;
    await setTimeout(50);
  }
  assert.fail("The flag workflow never reached the SonarQube wait");
}

test("a flag workflow killed mid-way resumes without repeating finished steps", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-recovery-"));
  const first = runChild(directory, "pause");
  context.after(async () => {
    first.child.kill();
    await first.exited;
    await rm(directory, { force: true, recursive: true });
  });
  await waitForSonarWait(directory, first.child);
  first.child.kill("SIGKILL");
  const interrupted = await first.exited;
  assert.notEqual(interrupted.code, 0);
  assert.equal(await lastFinishedStep(directory), "build", "the supervisor can tell where the flag stopped");

  const resumed = runChild(directory, "resume");
  context.after(() => resumed.child.kill());
  const result = await resumed.exited;
  assert.equal(result.code, 0, result.stderr);

  const counts = {};
  for (const name of await calls(directory)) counts[name] = (counts[name] ?? 0) + 1;
  // Finished before the kill: exactly once.
  assert.equal(counts.grepFlag, 1);
  assert.equal(counts.openWorkspace, 1);
  assert.equal(counts.runTirion, 1);
  assert.equal(counts.checkScope, 1);
  assert.equal(counts.runTests, 1);
  // The publish step was cut off, so it ran again; everything after it ran once.
  assert.equal(counts.commitAndPush, 2);
  assert.equal(counts.waitForPullRequestAnalysis, 2);
  assert.equal(counts.mergePullRequest, 1);
  assert.equal(counts.closeWorkspace, 1);

  const events = await readEvents(directory);
  const starts = (step) => events.filter((entry) => entry.event === "workflow.step.started" && entry.step === step).length;
  for (const step of ["scan", "scout", "workspace", "build"]) assert.equal(starts(step), 1, step);
  assert.equal(starts("publish"), 2);
  for (const step of ["gatekeeper", "merge", "reviewer", "result"]) assert.equal(starts(step), 1, step);
  assert.equal(events.at(-1).event, "workflow.finished");

  const saved = JSON.parse(await readFile(join(directory, "result.json"), "utf8"));
  assert.equal(saved.output.outcome, "merged");
  assert.equal(saved.output.build.rounds, 1);
});

test("a SonarQube janitor job killed mid-way resumes without repeating finished steps", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-recovery-janitor-"));
  const first = runChild(directory, "pause", "janitor");
  context.after(async () => {
    first.child.kill();
    await first.exited;
    await rm(directory, { force: true, recursive: true });
  });
  await waitForSonarWait(directory, first.child);
  first.child.kill("SIGKILL");
  assert.notEqual((await first.exited).code, 0);
  assert.equal(await lastFinishedStep(directory), "build");

  const resumed = runChild(directory, "resume", "janitor");
  context.after(() => resumed.child.kill());
  const result = await resumed.exited;
  assert.equal(result.code, 0, result.stderr);

  const counts = {};
  for (const name of await calls(directory)) counts[name] = (counts[name] ?? 0) + 1;
  for (const name of ["openWorkspace", "runTirion", "checkJanitorScope", "runTests", "mergePullRequest", "closeWorkspace"]) {
    assert.equal(counts[name], 1, name);
  }
  assert.equal(counts.readPullRequestIssues, 2, "once when publishing, once again before the merge");
  assert.equal(counts.commitAndPush, 2, "the cut-off publish step ran again");
  const saved = JSON.parse(await readFile(join(directory, "result.json"), "utf8"));
  assert.equal(saved.output.outcome, "merged");
  assert.equal(saved.output.fixedIssues.length, 2);
});
