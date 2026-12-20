import assert from "node:assert/strict";
import { test } from "node:test";
import { createFlagReader } from "../src/flags.mjs";

test("reads enabled and disabled flags as booleans", () => {
  const isEnabled = createFlagReader({ on: true, off: false, truthy: 1 });
  assert.equal(isEnabled("on"), true);
  assert.equal(isEnabled("off"), false);
  assert.equal(isEnabled("truthy"), true);
});

test("throws on a flag it does not know", () => {
  const isEnabled = createFlagReader({ known: true });
  assert.throws(() => isEnabled("unknown"), TypeError);
  assert.throws(() => createFlagReader(null)("anything"), TypeError);
  assert.throws(() => createFlagReader(undefined)("anything"), TypeError);
});

test("keeps its own copy of the states", () => {
  const states = { feature: false };
  const isEnabled = createFlagReader(states);
  states.feature = true;
  states.added = true;
  assert.equal(isEnabled("feature"), false);
  assert.throws(() => isEnabled("added"), TypeError);
});
