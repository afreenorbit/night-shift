import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";
import { shippingQuote } from "../src/shipping.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

const cartOf = (unitPrice) => ({ items: [{ sku: "ITEM", unitPrice, quantity: 1 }] });
const london = { country: "gb", postcode: "SW1A 1AA" };

test("quotes standard and express delivery", () => {
  assert.deepEqual(shippingQuote(cartOf(29.99), london, isEnabled), {
    country: "GB",
    options: [
      { id: "standard", price: 4.99, days: 3 },
      { id: "express", price: 9.99, days: 1 }
    ],
    giftWrap: { extraDays: 1 }
  });
});

test("standard delivery is free over 50.00", () => {
  assert.equal(shippingQuote(cartOf(50), london, isEnabled).options[0].price, 4.99);
  const quote = shippingQuote(cartOf(50.01), { country: "FR", postcode: "75001" }, isEnabled);
  assert.deepEqual(quote.options, [
    { id: "standard", price: 0, days: 5 },
    { id: "express", price: 19.99, days: 2 }
  ]);
});

test("rejects empty carts and unknown destinations", () => {
  assert.throws(() => shippingQuote({ items: [] }, london, isEnabled), RangeError);
  assert.throws(() => shippingQuote(cartOf(10), { country: "US", postcode: "10001" }, isEnabled), RangeError);
  assert.throws(() => shippingQuote(cartOf(10), { country: "GB", postcode: " " }, isEnabled), TypeError);
  assert.throws(() => shippingQuote(cartOf(10), null, isEnabled), TypeError);
  assert.throws(() => shippingQuote(cartOf(10), london, null), TypeError);
});

test("legacy behaviour (flag free_shipping_threshold): standard delivery is always charged", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), free_shipping_threshold: false });
  assert.equal(shippingQuote(cartOf(80), london, legacy).options[0].price, 4.99);
});

test("legacy behaviour (flag gift_wrap_option): no gift wrap delay", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), gift_wrap_option: false });
  const quote = shippingQuote(cartOf(29.99), london, legacy);
  assert.equal(Object.hasOwn(quote, "giftWrap"), false);
  assert.equal(quote.options.length, 2);
});

test("legacy behaviour (flag old_checkout_flow): no express option", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), old_checkout_flow: false });
  assert.deepEqual(shippingQuote(cartOf(29.99), london, legacy).options, [
    { id: "standard", price: 4.99, days: 3 }
  ]);
});
