import {
  assertCart,
  assertFlagReader,
  cartItemCount,
  cartSubtotalCents
} from "./cart.mjs";
import { fromCents, lineTotalCents } from "./cart.mjs";

const REVIEW_PATH = "/checkout/review";
const LEGACY_BASKET_PATH = "/basket/legacy";
const GIFT_WRAP_CENTS = 350;

// Where the "Checkout" button sends the shopper.
export function checkoutDestination(isEnabled) {
  assertFlagReader(isEnabled);
  if (isEnabled("old_checkout_flow")) {
    return REVIEW_PATH;
  }
  return LEGACY_BASKET_PATH;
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

  let heading = "Your basket";
  if (isEnabled("old_checkout_flow")) {
    heading = "Review your order";
  }

  const summary = {
    heading,
    lines,
    itemCount: cartItemCount(cart),
    subtotal: fromCents(cartSubtotalCents(cart)),
    nextStep: checkoutDestination(isEnabled)
  };
  if (isEnabled("gift_wrap_option")) {
    summary.giftWrap = { price: fromCents(GIFT_WRAP_CENTS) };
  }
  return summary;
}
