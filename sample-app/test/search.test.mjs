import assert from "node:assert/strict";
import { test } from "node:test";
import { searchProducts } from "../src/search.mjs";

const products = [
  { name: "Blue Mug", tags: ["kitchen", "ceramic"] },
  { name: "Green Tea", tags: ["drinks"] },
  { name: "Teapot", tags: ["kitchen"] },
  { name: "Gift Card" }
];
const names = (results) => results.map((product) => product.name);

test("matches part of a product name, ignoring case", () => {
  assert.deepEqual(names(searchProducts(products, "mug")), ["Blue Mug"]);
  assert.deepEqual(names(searchProducts(products, "TEA")), ["Green Tea", "Teapot"]);
  assert.deepEqual(names(searchProducts(products, "  blue mug ")), ["Blue Mug"]);
});

test("matches tags too", () => {
  assert.deepEqual(names(searchProducts(products, "Kitchen")), ["Blue Mug", "Teapot"]);
  assert.deepEqual(names(searchProducts(products, "cer")), ["Blue Mug"]);
});

test("returns nothing for blank or unmatched queries", () => {
  assert.deepEqual(searchProducts(products, "   "), []);
  assert.deepEqual(searchProducts(products, "lamp"), []);
});

test("rejects malformed input", () => {
  assert.throws(() => searchProducts(null, "mug"), TypeError);
  assert.throws(() => searchProducts(products, 42), TypeError);
  assert.throws(() => searchProducts([{ name: "" }], "mug"), TypeError);
  assert.throws(() => searchProducts([{ name: "Mug", tags: [1] }], "mug"), TypeError);
});
