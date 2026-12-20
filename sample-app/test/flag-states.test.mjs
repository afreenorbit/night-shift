import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { loadFlagStates, loadProductionFlagStates } from "../src/flag-states.mjs";

function withApprovals(content, run) {
  const dir = mkdtempSync(join(tmpdir(), "flag-states-"));
  try {
    const file = join(dir, "approvals.json");
    writeFileSync(file, JSON.stringify(content));
    return run(pathToFileURL(file));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("loads production states as a name to boolean map", () => {
  const states = loadProductionFlagStates();
  assert.ok(Object.keys(states).length > 0);
  for (const value of Object.values(states)) {
    assert.equal(typeof value, "boolean");
  }
  assert.deepEqual(loadFlagStates("production"), states);
});

test("reads the requested environment", () => {
  const approvals = {
    environments: ["staging", "production"],
    flags: [{ name: "a", states: { staging: { enabled: true }, production: { enabled: false } } }]
  };
  withApprovals(approvals, (url) => {
    assert.deepEqual(loadFlagStates("staging", url), { a: true });
    assert.deepEqual(loadFlagStates("production", url), { a: false });
  });
});

test("rejects unknown environments and malformed flags", () => {
  assert.throws(() => loadFlagStates(""), TypeError);
  assert.throws(() => loadFlagStates("qa"), RangeError);
  const broken = {
    environments: ["production"],
    flags: [{ name: "a", states: { production: { enabled: "yes" } } }]
  };
  withApprovals(broken, (url) => assert.throws(() => loadFlagStates("production", url), TypeError));
  withApprovals({ flags: [] }, (url) => assert.throws(() => loadFlagStates("production", url), TypeError));
});
