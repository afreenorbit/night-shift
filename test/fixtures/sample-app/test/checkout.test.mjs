import assert from "node:assert/strict";
import { test } from "node:test";
import { buildOrderSummary, checkoutDestination } from "../src/checkout.mjs";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

const cart = {
  items: [
    { sku: "MUG", name: "Blue Mug", unitPrice: 12.5, quantity: 2 },
    { sku: "TEA", unitPrice: 4.99, quantity: 1 }
  ]
};

test("checkout sends shoppers to the order review page", () => {
  assert.equal(checkoutDestination(isEnabled), "/checkout/review");
});

test("order summary lists lines, totals and the next step", () => {
  assert.deepEqual(buildOrderSummary(cart, isEnabled), {
    heading: "Review your order",
    lines: [
      { sku: "MUG", name: "Blue Mug", quantity: 2, lineTotal: 25 },
      { sku: "TEA", name: "TEA", quantity: 1, lineTotal: 4.99 }
    ],
    itemCount: 3,
    subtotal: 29.99,
    nextStep: "/checkout/review",
    giftWrap: { price: 3.5 }
  });
});

test("order summary rejects empty carts and missing flag readers", () => {
  assert.throws(() => buildOrderSummary({ items: [] }, isEnabled), RangeError);
  assert.throws(() => buildOrderSummary(null, isEnabled), TypeError);
  assert.throws(() => buildOrderSummary(cart, null), TypeError);
  assert.throws(() => checkoutDestination(undefined), TypeError);
});

test("legacy behaviour (flag old_checkout_flow): checkout goes to the legacy basket", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), old_checkout_flow: false });
  assert.equal(checkoutDestination(legacy), "/basket/legacy");
  const summary = buildOrderSummary(cart, legacy);
  assert.equal(summary.heading, "Your basket");
  assert.equal(summary.nextStep, "/basket/legacy");
});

test("legacy behaviour (flag gift_wrap_option): no gift wrap is offered", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), gift_wrap_option: false });
  const summary = buildOrderSummary(cart, legacy);
  assert.equal(Object.hasOwn(summary, "giftWrap"), false);
  assert.equal(summary.heading, "Review your order");
});
