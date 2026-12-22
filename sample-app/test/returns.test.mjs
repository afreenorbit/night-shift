import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";
import { returnDeadline, returnLabelOffer, returnSummary } from "../src/returns.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

const orderDate = new Date("2025-12-01T12:00:00Z");

test("orders can be returned for 60 days", () => {
  assert.equal(returnDeadline(orderDate, isEnabled).toISOString(), "2026-01-30T12:00:00.000Z");
  assert.equal(orderDate.toISOString(), "2025-12-01T12:00:00.000Z");
});

test("the return summary offers a free label", () => {
  assert.deepEqual(returnSummary(orderDate, isEnabled), {
    deadline: new Date("2026-01-30T12:00:00.000Z"),
    label: { freeLabel: true, message: "Free returns: we email you a prepaid label." }
  });
  assert.throws(() => returnLabelOffer(null), TypeError);
});

test("legacy behaviour (flag free_returns_label): the customer pays postage", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), free_returns_label: false });
  assert.deepEqual(returnLabelOffer(legacy), {
    freeLabel: false,
    message: "You pay the postage for your return."
  });
});

test("the return deadline needs a valid order date and a flag reader", () => {
  assert.throws(() => returnDeadline("2025-12-01", isEnabled), TypeError);
  assert.throws(() => returnDeadline(new Date("nonsense"), isEnabled), TypeError);
  assert.throws(() => returnDeadline(orderDate, null), TypeError);
});
