import assert from "node:assert/strict";
import { test } from "node:test";
import { couponPercent } from "../src/coupons.mjs";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

test("reads the percentage from a coupon code", () => {
  assert.equal(couponPercent("SAVE10", isEnabled), 10);
  assert.equal(couponPercent("SAVE5", isEnabled), 5);
});

test("does not recognise other codes", () => {
  for (const code of ["", "SAVE", "SAVE0", "SAVE100", "save10", "SAVE10 "]) {
    assert.equal(couponPercent(code, isEnabled), null, JSON.stringify(code));
  }
  assert.throws(() => couponPercent(10, isEnabled), TypeError);
  assert.throws(() => couponPercent("SAVE10", undefined), TypeError);
});

test("legacy behaviour (flag legacy_coupon_format): old hyphenated codes are accepted too", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), legacy_coupon_format: true });
  assert.equal(couponPercent("SAVE-10", legacy), 10);
  assert.equal(couponPercent("SAVE10", legacy), 10);
});
