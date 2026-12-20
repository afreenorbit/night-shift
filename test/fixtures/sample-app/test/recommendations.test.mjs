import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";
import { recommend } from "../src/recommendations.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

const products = [
  { sku: "MUG", tags: ["kitchen", "ceramic"], popularity: 90 },
  { sku: "TEAPOT", tags: ["kitchen", "ceramic"], popularity: 40 },
  { sku: "COASTER", tags: ["kitchen"], popularity: 50 },
  { sku: "CARD", tags: ["gift"], popularity: 80 },
  { sku: "BOOK", tags: ["gift", "reading"], popularity: 80 },
  { sku: "LAMP", tags: ["home"], popularity: 10 }
];
const cart = { items: [{ sku: "MUG", unitPrice: 8, quantity: 1 }] };

test("recommends the most popular products not already in the cart", () => {
  assert.deepEqual(recommend(products, cart, isEnabled), ["BOOK", "CARD", "COASTER"]);
  assert.deepEqual(recommend(products, { items: [] }, isEnabled), ["MUG", "BOOK", "CARD"]);
});

test("returns fewer recommendations when few products are left", () => {
  assert.deepEqual(recommend(products.slice(0, 2), cart, isEnabled), ["TEAPOT"]);
  assert.deepEqual(recommend([], cart, isEnabled), []);
});

test("rejects malformed input", () => {
  assert.throws(() => recommend(null, cart, isEnabled), TypeError);
  assert.throws(() => recommend(products, null, isEnabled), TypeError);
  assert.throws(() => recommend([{ sku: "X", tags: [] }], cart, isEnabled), TypeError);
  assert.throws(() => recommend(products, cart, undefined), TypeError);
});

test("with ml_recommendations on, ranks by shared tags with the cart", () => {
  const ml = createFlagReader({ ...loadProductionFlagStates(), ml_recommendations: true });
  assert.deepEqual(recommend(products, cart, ml), ["TEAPOT", "COASTER", "BOOK"]);
});
