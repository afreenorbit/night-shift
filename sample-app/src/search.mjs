// Product search for the storefront search box.
export function searchProducts(products, query, isEnabled) {
  if (!Array.isArray(products)) {
    throw new TypeError("products must be an array");
  }
  if (typeof query !== "string") {
    throw new TypeError("query must be a string");
  }
  if (typeof isEnabled !== "function") {
    throw new TypeError("isEnabled must be a flag reader function");
  }
  products.forEach((product, index) => assertProduct(product, index));

  const needle = query.trim();
  if (needle === "") {
    return [];
  }

  if (!isEnabled("fuzzy_search")) {
    return products.filter((product) => product.name === needle);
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
