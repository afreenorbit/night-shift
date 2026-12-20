import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { scriptedModel } from "@future-agi/omega-core/testing";
import { runNightShift } from "../src/night-shift.mjs";

test("the Scout and Reviewer hand off a selected candidate through preparation and verification", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-workflow-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  const model = scriptedModel({ turns: ["The old checkout path can go.", "The checkout test passed."] });
  const calls = [];
  const result = await runNightShift({
    directory,
    model,
    prepare: async ({ candidate }) => {
      calls.push(["prepare", candidate]);
      return { status: "prepared", reason: "fixture" };
    },
    verify: async ({ candidate }) => {
      calls.push(["verify", candidate]);
      return { status: "passed", reason: "fixture" };
    }
  });
  assert.equal(result.status, "succeeded", JSON.stringify(result.steps));
  const candidate = { name: "old_checkout_flow", enabled: true };
  assert.deepEqual(calls, [["prepare", candidate], ["verify", candidate]]);
  assert.equal(model.calls, 2);
  assert.equal(result.output.verification.status, "passed");
  assert.equal(result.output.sonarQube.main.status, "pending");
  assert.equal(result.output.sonarQube.patch, "pending");
});

test("a failing SonarQube main gate stops the patch worker", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-gate-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  const model = scriptedModel({ turns: ["A flag is eligible.", "The main gate needs attention."] });
  let attempted = false;
  const prepare = () => { attempted = true; };
  const result = await runNightShift({
    directory, model, prepare, gate: () => ({ status: "failed" })
  });
  assert.equal(attempted, false);
  assert.equal(result.output.preparation.status, "skipped");
  assert.equal(result.output.sonarQube.main.status, "failed");
});
