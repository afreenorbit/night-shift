import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";

const childScript = `
  import { appendFile } from "node:fs/promises";
  import { join } from "node:path";
  import { OmegaRuntime, ToolRegistry, defineWorkflow, inputStep, outputStep, tool, toolStep } from "@future-agi/omega-core";
  import { runCheckpointed } from "./src/run-checkpointed.mjs";

  const [directory, mode] = process.argv.slice(1);
  const tools = new ToolRegistry();
  tools.register(tool({
    name: "prepare_patch",
    description: "Record the test patch",
    inputSchema: {},
    execute: async () => {
      await appendFile(join(directory, "patch.txt"), "prepared\\n");
      return { ready: true };
    }
  }));
  tools.register(tool({
    name: "verify_patch",
    description: "Read the test patch without changing it",
    annotations: { readOnly: true },
    inputSchema: {},
    execute: async () => {
      if (mode === "pause") await new Promise(() => setInterval(() => {}, 1000));
      return { passed: true };
    }
  }));
  const workflow = defineWorkflow({
    id: "recovery-test",
    name: "Recovery test",
    steps: [
      inputStep(),
      toolStep("prepare", "prepare_patch"),
      toolStep("verify", "verify_patch"),
      outputStep("report", { inputFrom: "nodes.verify.content" })
    ]
  }).workflow;
  const result = await runCheckpointed({
    directory, workflow, runtime: new OmegaRuntime({ tools }), input: {}, resume: mode === "resume"
  });
  if (result.status !== "succeeded") {
    console.error(result);
    process.exitCode = 1;
  }
`;

function runChild(directory, mode) {
  const child = spawn(process.execPath, ["--input-type=module", "-e", childScript, directory, mode]);
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
  const exited = once(child, "exit").then(([code, signal]) => ({ code, signal, stderr }));
  return { child, exited };
}

async function waitForVerification(directory, child) {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline && child.exitCode === null) {
    let log;
    try {
      log = await readFile(join(directory, "events.jsonl"), "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (log?.split("\n").some((line) =>
      line.includes('"event":"workflow.step.started"') && line.includes('"step":"verify"')
    )) return;
    await setTimeout(50);
  }
  assert.fail("Worker did not reach verification");
}

test("an interrupted Omega run resumes without preparing the patch twice", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-recovery-"));
  const first = runChild(directory, "pause");
  context.after(async () => {
    first.child.kill();
    await first.exited;
    await rm(directory, { force: true, recursive: true });
  });
  await waitForVerification(directory, first.child);
  first.child.kill("SIGKILL");
  const interrupted = await first.exited;
  assert.notEqual(interrupted.code, 0);

  const resumed = runChild(directory, "resume");
  context.after(() => resumed.child.kill());
  const result = await resumed.exited;
  assert.equal(result.code, 0, result.stderr);
  assert.equal(await readFile(join(directory, "patch.txt"), "utf8"), "prepared\n");
  const log = await readFile(join(directory, "events.jsonl"), "utf8");
  const events = log.trim().split("\n").map((line) => JSON.parse(line));
  const starts = events.filter(({ event }) => event === "workflow.step.started");
  assert.equal(starts.filter(({ step }) => step === "prepare").length, 1);
  assert.equal(starts.filter(({ step }) => step === "verify").length, 2);
  assert.equal(events.at(-1).event, "workflow.finished");
});
