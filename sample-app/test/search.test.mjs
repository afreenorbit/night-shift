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

test("returns nothing for searches shorter than 2 characters", () => {
  assert.deepEqual(searchProducts(products, "k", isEnabled), []);
  assert.deepEqual(searchProducts(products, " k ", isEnabled), []);
  assert.deepEqual(names(searchProducts(products, "ki", isEnabled)), ["Blue Mug", "Teapot"]);
});

test("legacy behaviour (flag search_min_two_chars): one character is enough", () => {
  const legacy = createFlagReader({ ...loadProductionFlagStates(), search_min_two_chars: false });
  assert.deepEqual(names(searchProducts(products, "k", legacy)), ["Blue Mug", "Green Tea", "Teapot"]);
  assert.deepEqual(searchProducts(products, "   ", legacy), []);
});

test("rejects malformed input", () => {
  assert.throws(() => searchProducts(null, "mug", isEnabled), TypeError);
  assert.throws(() => searchProducts(products, 42, isEnabled), TypeError);
  assert.throws(() => searchProducts(products, "mug", null), TypeError);
  assert.throws(() => searchProducts([{ name: "" }], "mug", isEnabled), TypeError);
  assert.throws(() => searchProducts([{ name: "Mug", tags: [1] }], "mug", isEnabled), TypeError);
});
