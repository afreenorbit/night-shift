// Shared cart validation and money helpers. Amounts are handled in whole cents
// internally so that sums never pick up floating point drift.

export function assertCart(cart) {
  if (cart === null || typeof cart !== "object" || !Array.isArray(cart.items)) {
    throw new TypeError("cart must be an object with an items array");
  }
  cart.items.forEach((item, index) => assertLineItem(item, index));
  return cart;
}

function assertLineItem(item, index) {
  if (item === null || typeof item !== "object") {
    throw new TypeError(`cart item ${index} must be an object`);
  }
  if (typeof item.sku !== "string" || item.sku.trim() === "") {
    throw new TypeError(`cart item ${index} needs a sku`);
  }
  if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0 || !isWholeCents(item.unitPrice)) {
    throw new RangeError(`cart item ${item.sku} has an invalid unit price`);
  }
  if (!Number.isInteger(item.quantity) || item.quantity < 1) {
    throw new RangeError(`cart item ${item.sku} needs a positive whole quantity`);
  }
}

function isWholeCents(amount) {
  return Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6;
}

export function toCents(amount) {
  return Math.round(amount * 100);
}

export function fromCents(cents) {
  return cents / 100;
}

export function lineTotalCents(item) {
  return toCents(item.unitPrice) * item.quantity;
}

export function cartSubtotalCents(cart) {
  return assertCart(cart).items.reduce((sum, item) => sum + lineTotalCents(item), 0);
}

export function cartItemCount(cart) {
  return assertCart(cart).items.reduce((count, item) => count + item.quantity, 0);
}

export function assertFlagReader(isEnabled) {
  if (typeof isEnabled !== "function") {
    throw new TypeError("isEnabled must be a flag reader function");
  }
}

export function assertDate(value, label) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new TypeError(`${label} must be a valid Date`);
  }
}

const SAVED_CART_DAYS = 7;
const LONG_SAVED_CART_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Whether a cart saved at savedAt is too old to be restored at now.
export function isSavedCartExpired(savedAt, now, isEnabled) {
  assertFlagReader(isEnabled);
  assertDate(savedAt, "savedAt");
  assertDate(now, "now");
  const days = isEnabled("saved_cart_30d") ? LONG_SAVED_CART_DAYS : SAVED_CART_DAYS;
  return now.getTime() - savedAt.getTime() > days * MS_PER_DAY;
}
