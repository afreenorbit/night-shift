import assert from "node:assert/strict";
import { test } from "node:test";
import { checkoutDestination } from "./checkout.mjs";

test("checkout leads to order review with the rollout enabled", () => {
  assert.equal(checkoutDestination(() => true), "/checkout/review");
});
