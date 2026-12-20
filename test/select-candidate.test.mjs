import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { selectCandidate } from "../src/select-candidate.mjs";

const fixture = JSON.parse(await readFile(new URL("../fixtures/flagsmith.snapshot.json", import.meta.url), "utf8"));

test("selects the flag with a consistent rollout and retirement approval", () => {
  const result = selectCandidate(fixture);
  assert.deepEqual(result.candidate, { name: "old_checkout_flow", enabled: true });
  assert.deepEqual(result.skipped.map(({ name }) => name).sort(), ["checkout_v2", "guildgate_kill_switch"]);
});

test("rejects an invalid or incomplete environment list", () => {
  assert.throws(() => selectCandidate(null), TypeError);
  for (const environments of [[], ["staging", "staging"], ["staging", null], [" "]]) {
    assert.throws(() => selectCandidate({ ...fixture, environments }), TypeError);
  }
});

test("requires valid observations with the same state and no overrides", () => {
  const [base] = fixture.flags;
  const approved = base.states.staging;
  for (const badProduction of [
    undefined,
    { ...approved, enabled: false },
    { ...approved, enabled: "true" },
    { ...approved, segmentOverrides: 1 },
    { ...approved, identityOverrides: 1 },
    { ...approved, identityOverrides: "0" }
  ]) {
    const flag = { ...base, states: { staging: approved, production: badProduction } };
    const result = selectCandidate({ ...fixture, flags: [flag] });
    assert.equal(result.candidate, null);
    assert.equal(typeof result.skipped[0].reason, "string");
  }
});

test("can select a flag that is off uniformly but never a Guildgate control flag", () => {
  const state = { enabled: false, segmentOverrides: 0, identityOverrides: 0 };
  const states = { staging: state, production: state };
  const flag = { name: "legacy_banner", type: "boolean", retirementApproved: true, states };
  const result = selectCandidate({
    ...fixture,
    flags: [flag, { ...flag, name: "guildgate_kill_switch" }]
  });
  assert.deepEqual(result.candidate, { name: "legacy_banner", enabled: false });
  assert.equal(result.skipped[0].name, "guildgate_kill_switch");
});
