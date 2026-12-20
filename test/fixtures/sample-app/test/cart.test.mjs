import assert from "node:assert/strict";
import { test } from "node:test";
import { assertCart, assertFlagReader, cartItemCount, cartSubtotalCents } from "../src/cart.mjs";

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
