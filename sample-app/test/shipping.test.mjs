import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";
import { parcelWeightBands, shippingQuote } from "../src/shipping.mjs";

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

test("the parcel weight bands list every limit", () => {
  const bands = parcelWeightBands(isEnabled);
  assert.equal(bands.length, 4);
  for (const grams of [500, 2000, 10000, 30000]) {
    assert.ok(bands.includes(grams));
  }
  assert.throws(() => parcelWeightBands(null), TypeError);
});

test("legacy behaviour (flag parcel_bands_v1): three bands, lightest first", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), parcel_bands_v1: true });
  assert.deepEqual(parcelWeightBands(legacy), [1000, 5000, 20000]);
});
