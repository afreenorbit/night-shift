import { assertCart, assertFlagReader } from "./cart.mjs";

const MAX_RECOMMENDATIONS = 3;

// Suggests products the shopper does not already have in the cart.
export function recommend(products, cart, isEnabled) {
  assertFlagReader(isEnabled);
  assertCart(cart);
  if (!Array.isArray(products)) {
    throw new TypeError("products must be an array");
  }
  products.forEach((product, index) => assertProduct(product, index));

  const inCart = new Set(cart.items.map((item) => item.sku));
  const candidates = products.filter((product) => !inCart.has(product.sku));

  if (isEnabled("ml_recommendations")) {
    const cartTags = new Set(
      products.filter((product) => inCart.has(product.sku)).flatMap((product) => product.tags)
    );
    const affinity = (product) => product.tags.filter((tag) => cartTags.has(tag)).length;
    candidates.sort((a, b) => affinity(b) - affinity(a) || byPopularity(a, b));
  } else {
    candidates.sort(byPopularity);
  }

  return candidates.slice(0, MAX_RECOMMENDATIONS).map((product) => product.sku);
}

function byPopularity(a, b) {
  return b.popularity - a.popularity || a.sku.localeCompare(b.sku);
}

function assertProduct(product, index) {
  if (product === null || typeof product !== "object") {
    throw new TypeError(`product ${index} must be an object`);
  }
  if (typeof product.sku !== "string" || product.sku.trim() === "") {
    throw new TypeError(`product ${index} needs a sku`);
  }
  if (!Array.isArray(product.tags) || product.tags.some((tag) => typeof tag !== "string")) {
    throw new TypeError(`product ${product.sku} needs a tags array`);
  }
  if (!Number.isFinite(product.popularity)) {
    throw new TypeError(`product ${product.sku} needs a numeric popularity`);
  }
}
