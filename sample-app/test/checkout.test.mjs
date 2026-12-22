import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildOrderSummary,
  checkoutDestination,
  validateGiftMessage,
  validateOrderNotes
} from "../src/checkout.mjs";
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
    giftWrap: { price: 3.5 },
    expressCheckout: { label: "Express checkout", path: "/checkout/express" }
  });
});

test("order summary rejects empty carts and missing flag readers", () => {
  assert.throws(() => buildOrderSummary({ items: [] }, isEnabled), RangeError);
  assert.throws(() => buildOrderSummary(null, isEnabled), TypeError);
  assert.throws(() => buildOrderSummary(cart, null), TypeError);
  assert.throws(() => checkoutDestination(undefined), TypeError);
});

test("order notes can be up to 500 characters", () => {
  const longest = "a".repeat(500);
  assert.equal(validateOrderNotes(longest, isEnabled), longest);
  assert.throws(() => validateOrderNotes(`${longest}a`, isEnabled), RangeError);
  assert.throws(() => validateOrderNotes(undefined, isEnabled), TypeError);
  assert.throws(() => validateOrderNotes("", null), TypeError);
});

test("gift messages can be up to 120 characters", () => {
  const longest = "a".repeat(120);
  assert.equal(validateGiftMessage(longest, isEnabled), longest);
  assert.throws(() => validateGiftMessage(`${longest}a`, isEnabled), RangeError);
  assert.throws(() => validateGiftMessage(undefined, isEnabled), TypeError);
  assert.throws(() => validateGiftMessage("Happy birthday", null), TypeError);
});

test("legacy behaviour (flag gift_message_120): gift messages stop at 60 characters", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), gift_message_120: false });
  const longest = "a".repeat(60);
  assert.equal(validateGiftMessage(longest, legacy), longest);
  assert.throws(() => validateGiftMessage(`${longest}a`, legacy), RangeError);
});

test("legacy behaviour (flag express_checkout_button): no express option is offered", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), express_checkout_button: false });
  assert.equal(Object.hasOwn(buildOrderSummary(cart, legacy), "expressCheckout"), false);
});
