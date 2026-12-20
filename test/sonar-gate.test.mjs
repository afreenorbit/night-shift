import assert from "node:assert/strict";
import { test } from "node:test";
import { readMainGate } from "../src/sonar-gate.mjs";

test("SonarQube verdicts use the requested public project and main branch", async () => {
  const passed = await readMainGate("sample", async (url, { signal }) => {
    assert.equal(url, "https://sonarcloud.io/api/qualitygates/project_status?projectKey=sample&branch=main");
    assert.ok(signal);
    return Response.json({ projectStatus: { status: "OK" } });
  });
  assert.equal(passed.status, "passed");

  const failed = await readMainGate("sample", async () => Response.json({
    projectStatus: {
      status: "ERROR",
      conditions: [{ status: "ERROR", metricKey: "new_coverage" }, { status: "OK", metricKey: "other" }]
    }
  }));
  assert.equal(failed.status, "failed");
  assert.deepEqual(failed.metrics, ["new_coverage"]);
});

test("missing and unavailable SonarQube results remain pending", async () => {
  assert.equal((await readMainGate()).status, "pending");
  assert.equal((await readMainGate("sample", async () => new Response(null, { status: 404 }))).status, "pending");
  assert.equal((await readMainGate("sample", async () => Response.json({ projectStatus: { status: "NONE" } }))).status, "pending");
  assert.equal((await readMainGate("sample", async () => { throw new Error("offline"); })).status, "pending");
});
