import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProductionFlagStates } from "../src/flag-states.mjs";
import { createFlagReader } from "../src/flags.mjs";
import { searchProducts } from "../src/search.mjs";

const isEnabled = createFlagReader(loadProductionFlagStates());

const products = [
  { name: "Blue Mug", tags: ["kitchen", "ceramic"] },
  { name: "Green Tea", tags: ["drinks"] },
  { name: "Teapot", tags: ["kitchen"] },
  { name: "Gift Card" }
];
const names = (results) => results.map((product) => product.name);

test("matches part of a product name, ignoring case", () => {
  assert.deepEqual(names(searchProducts(products, "mug", isEnabled)), ["Blue Mug"]);
  assert.deepEqual(names(searchProducts(products, "TEA", isEnabled)), ["Green Tea", "Teapot"]);
  assert.deepEqual(names(searchProducts(products, "  blue mug ", isEnabled)), ["Blue Mug"]);
});

test("matches tags too", () => {
  assert.deepEqual(names(searchProducts(products, "Kitchen", isEnabled)), ["Blue Mug", "Teapot"]);
  assert.deepEqual(names(searchProducts(products, "cer", isEnabled)), ["Blue Mug"]);
});

test("returns nothing for blank or unmatched queries", () => {
  assert.deepEqual(searchProducts(products, "   ", isEnabled), []);
  assert.deepEqual(searchProducts(products, "lamp", isEnabled), []);
});

test("rejects malformed input", () => {
  assert.throws(() => searchProducts(null, "mug", isEnabled), TypeError);
  assert.throws(() => searchProducts(products, 42, isEnabled), TypeError);
  assert.throws(() => searchProducts(products, "mug", null), TypeError);
  assert.throws(() => searchProducts([{ name: "" }], "mug", isEnabled), TypeError);
  assert.throws(() => searchProducts([{ name: "Mug", tags: [1] }], "mug", isEnabled), TypeError);
});

test("legacy behaviour (flag fuzzy_search): exact name match only", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), fuzzy_search: false });
  assert.deepEqual(names(searchProducts(products, "Blue Mug", legacy)), ["Blue Mug"]);
  assert.deepEqual(searchProducts(products, "blue mug", legacy), []);
  assert.deepEqual(searchProducts(products, "kitchen", legacy), []);
});
