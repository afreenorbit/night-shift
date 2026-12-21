import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";
import { tierLadder } from "../src/loyalty.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

test("the tier ladder lists every loyalty threshold", () => {
  const ladder = tierLadder(isEnabled);
  assert.deepEqual(ladder, [0, 500, 2000, 10000]);
  assert.throws(() => tierLadder("flags"), TypeError);
});
