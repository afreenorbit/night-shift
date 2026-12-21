import assert from "node:assert/strict";
import { test } from "node:test";
import { assertCart, assertFlagReader, cartItemCount, cartSubtotalCents, isSavedCartExpired } from "../src/cart.mjs";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());
const savedAt = new Date("2025-12-01T00:00:00Z");

const cart = {
  items: [
    { sku: "MUG", unitPrice: 12.5, quantity: 2 },
    { sku: "TEA", unitPrice: 0.1, quantity: 3 }
  ]
};

test("sums the cart in whole cents", () => {
  assert.equal(cartSubtotalCents(cart), 2530);
  assert.equal(cartItemCount(cart), 5);
  assert.equal(cartSubtotalCents({ items: [] }), 0);
});

test("rejects malformed carts", () => {
  for (const bad of [
    null,
    {},
    { items: [null] },
    { items: [{ sku: "", unitPrice: 1, quantity: 1 }] },
    { items: [{ sku: "A", unitPrice: -1, quantity: 1 }] },
    { items: [{ sku: "A", unitPrice: 1.001, quantity: 1 }] },
    { items: [{ sku: "A", unitPrice: 1, quantity: 0 }] },
    { items: [{ sku: "A", unitPrice: 1, quantity: 1.5 }] }
  ]) {
    assert.throws(() => assertCart(bad));
  }
});

test("requires a flag reader function", () => {
  assert.throws(() => assertFlagReader(undefined), TypeError);
  assert.doesNotThrow(() => assertFlagReader(() => true));
});

test("a saved cart expires after 30 days", () => {
  assert.equal(isSavedCartExpired(savedAt, new Date("2025-12-31T00:00:00Z"), isEnabled), false);
  assert.equal(isSavedCartExpired(savedAt, new Date("2025-12-31T00:00:00.001Z"), isEnabled), true);
});

test("saved cart expiry needs valid dates and a flag reader", () => {
  assert.throws(() => isSavedCartExpired(null, savedAt, isEnabled), TypeError);
  assert.throws(() => isSavedCartExpired(savedAt, new Date("nonsense"), isEnabled), TypeError);
  assert.throws(() => isSavedCartExpired(savedAt, savedAt, undefined), TypeError);
});

test("legacy behaviour (flag saved_cart_30d): a saved cart expires after 7 days", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), saved_cart_30d: false });
  assert.equal(isSavedCartExpired(savedAt, new Date("2025-12-08T00:00:00Z"), legacy), false);
  assert.equal(isSavedCartExpired(savedAt, new Date("2025-12-08T00:00:00.001Z"), legacy), true);
});
