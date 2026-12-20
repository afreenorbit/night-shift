import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";
import { priceCart } from "../src/pricing.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

const smallCart = {
  items: [
    { sku: "MUG", unitPrice: 12.5, quantity: 2 },
    { sku: "TEA", unitPrice: 4.99, quantity: 1 }
  ]
};
// 5% bulk discount on 100.10 is exactly 5.005.
const halfCentCart = { items: [{ sku: "KETTLE", unitPrice: 100.1, quantity: 1 }] };

test("adds 20% VAT and no discount to a small cart", () => {
  assert.deepEqual(priceCart(smallCart, isEnabled), {
    subtotal: 29.99,
    discount: 0,
    vat: 6,
    total: 35.99
  });
});

test("gives 5% off from 100.00 and rounds half a cent to even", () => {
  assert.deepEqual(priceCart(halfCentCart, isEnabled), {
    subtotal: 100.1,
    discount: 5,
    vat: 19.02,
    total: 114.12
  });
  const roundsUp = { items: [{ sku: "KETTLE", unitPrice: 100.3, quantity: 1 }] };
  assert.deepEqual(priceCart(roundsUp, isEnabled), {
    subtotal: 100.3,
    discount: 5.02,
    vat: 19.06,
    total: 114.34
  });
});

test("prices an empty cart at zero and rejects bad input", () => {
  assert.deepEqual(priceCart({ items: [] }, isEnabled), { subtotal: 0, discount: 0, vat: 0, total: 0 });
  assert.throws(() => priceCart(null, isEnabled), TypeError);
  assert.throws(() => priceCart(smallCart, "flags"), TypeError);
});

test("legacy behaviour (flag rounding_v2): half a cent rounds up", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), rounding_v2: false });
  assert.deepEqual(priceCart(halfCentCart, legacy), {
    subtotal: 100.1,
    discount: 5.01,
    vat: 19.02,
    total: 114.11
  });
});

test("legacy behaviour (flag legacy_tax_table): 17.5% VAT from the old rate table", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), legacy_tax_table: true });
  assert.deepEqual(priceCart(smallCart, legacy), {
    subtotal: 29.99,
    discount: 0,
    vat: 5.25,
    total: 35.24
  });
});

test("legacy behaviour (flag holiday_discount_2025): 10% holiday discount", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), holiday_discount_2025: true });
  assert.deepEqual(priceCart(smallCart, legacy), {
    subtotal: 29.99,
    discount: 3,
    vat: 5.4,
    total: 32.39
  });
});
