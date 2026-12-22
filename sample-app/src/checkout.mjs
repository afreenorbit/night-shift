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
const LONG_ORDER_NOTES_MAX = 500;
const GIFT_MESSAGE_MAX = 120;
const LEGACY_GIFT_MESSAGE_MAX = 60;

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
  if (notes.length > LONG_ORDER_NOTES_MAX) {
    throw new RangeError(`order notes must be at most ${LONG_ORDER_NOTES_MAX} characters`);
  }
  return notes;
}

// Returns the gift message printed on the card, or throws when it is too long for the card.
export function validateGiftMessage(message, isEnabled) {
  assertFlagReader(isEnabled);
  if (typeof message !== "string") {
    throw new TypeError("gift message must be a string");
  }
  const max = isEnabled("gift_message_120") ? GIFT_MESSAGE_MAX : LEGACY_GIFT_MESSAGE_MAX;
  if (message.length > max) {
    throw new RangeError(`gift message must be at most ${max} characters`);
  }
  return message;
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
