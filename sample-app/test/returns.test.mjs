import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";
import { returnDeadline } from "../src/returns.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

const orderDate = new Date("2025-12-01T12:00:00Z");

test("orders can be returned for 60 days", () => {
  assert.equal(returnDeadline(orderDate, isEnabled).toISOString(), "2026-01-30T12:00:00.000Z");
  assert.equal(orderDate.toISOString(), "2025-12-01T12:00:00.000Z");
});

test("the return deadline needs a valid order date and a flag reader", () => {
  assert.throws(() => returnDeadline("2025-12-01", isEnabled), TypeError);
  assert.throws(() => returnDeadline(new Date("nonsense"), isEnabled), TypeError);
  assert.throws(() => returnDeadline(orderDate, null), TypeError);
});

test("legacy behaviour (flag returns_window_60d): orders can be returned for 30 days", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), returns_window_60d: false });
  assert.equal(returnDeadline(orderDate, legacy).toISOString(), "2025-12-31T12:00:00.000Z");
});
