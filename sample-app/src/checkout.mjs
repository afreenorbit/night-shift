import {
  assertCart,
  assertFlagReader,
  cartItemCount,
  cartSubtotalCents
} from "./cart.mjs";
import { fromCents, lineTotalCents } from "./cart.mjs";

const REVIEW_PATH = "/checkout/review";
const GIFT_WRAP_CENTS = 350;
const EXPRESS_PATH = "/checkout/express";
const ORDER_NOTES_MAX = 200;
const LONG_ORDER_NOTES_MAX = 500;

// Where the "Checkout" button sends the shopper.
export function checkoutDestination(isEnabled) {
  assertFlagReader(isEnabled);
  return REVIEW_PATH;
}

// Returns the shopper's delivery notes, or throws when they are too long to print on the parcel slip.
export function validateOrderNotes(notes, isEnabled) {
  assertFlagReader(isEnabled);
  if (typeof notes !== "string") {
    throw new TypeError("order notes must be a string");
  }
  const limit = isEnabled("order_notes_long") ? LONG_ORDER_NOTES_MAX : ORDER_NOTES_MAX;
  if (notes.length > limit) {
    throw new RangeError(`order notes must be at most ${limit} characters`);
  }
  return notes;
}

// A read-only summary of the cart shown before payment.
export function buildOrderSummary(cart, isEnabled) {
  assertCart(cart);
  assertFlagReader(isEnabled);
  if (cart.items.length === 0) {
    throw new RangeError("cannot summarise an empty cart");
  }

  const lines = cart.items.map((item) => ({
    sku: item.sku,
    name: typeof item.name === "string" && item.name.trim() !== "" ? item.name : item.sku,
    quantity: item.quantity,
    lineTotal: fromCents(lineTotalCents(item))
  }));

  const heading = "Review your order";

  const summary = {
    heading,
    lines,
    itemCount: cartItemCount(cart),
    subtotal: fromCents(cartSubtotalCents(cart)),
    nextStep: checkoutDestination(isEnabled)
  };
  summary.giftWrap = { price: fromCents(GIFT_WRAP_CENTS) };
  if (isEnabled("express_checkout_button")) {
    summary.expressCheckout = { label: "Express checkout", path: EXPRESS_PATH };
  }
  return summary;
}
