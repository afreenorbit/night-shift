import { assertFlagReader } from "./cart.mjs";

// Product search for the storefront search box.
export function searchProducts(products, query, isEnabled) {
  assertFlagReader(isEnabled);
  if (!Array.isArray(products)) {
    throw new TypeError("products must be an array");
  }
  if (typeof query !== "string") {
    throw new TypeError("query must be a string");
  }
  products.forEach((product, index) => assertProduct(product, index));

  const needle = query.trim();
  const minLength = isEnabled("search_min_two_chars") ? 2 : 1;
  if (needle.length < minLength) {
    return [];
  }

  const lowered = needle.toLowerCase();
  return products.filter((product) => matchesLoosely(product, lowered));
}

function matchesLoosely(product, loweredNeedle) {
  if (product.name.toLowerCase().includes(loweredNeedle)) {
    return true;
  }
  return (product.tags ?? []).some((tag) => tag.toLowerCase().includes(loweredNeedle));
}

function assertProduct(product, index) {
  if (product === null || typeof product !== "object") {
    throw new TypeError(`product ${index} must be an object`);
  }
  if (typeof product.name !== "string" || product.name.trim() === "") {
    throw new TypeError(`product ${index} needs a name`);
  }
  if (product.tags !== undefined) {
    if (!Array.isArray(product.tags) || product.tags.some((tag) => typeof tag !== "string")) {
      throw new TypeError(`product ${product.name} has invalid tags`);
    }
  }
}
