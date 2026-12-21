import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";
import { tierLadder } from "../src/loyalty.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

test("the tier ladder lists every loyalty threshold", () => {
  const ladder = tierLadder(isEnabled);
  assert.equal(ladder.length, 4);
  for (const points of [0, 500, 2000, 10000]) {
    assert.ok(ladder.includes(points), `missing ${points}`);
  }
  assert.throws(() => tierLadder("flags"), TypeError);
});

test("legacy behaviour (flag loyalty_tiers_v1): the three v1 tiers, lowest first", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), loyalty_tiers_v1: true });
  assert.deepEqual(tierLadder(legacy), [0, 1000, 5000]);
});
