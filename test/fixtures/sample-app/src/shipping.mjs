import { assertFlagReader, cartItemCount, cartSubtotalCents, fromCents } from "./cart.mjs";

const FREE_SHIPPING_OVER_CENTS = 5000;
// Gift-wrapped parcels are packed by hand and leave the warehouse a day later.
const GIFT_WRAP_EXTRA_DAYS = 1;

// Prices per destination country, in cents.
const RATES = {
  GB: { standardCents: 499, standardDays: 3, expressCents: 999, expressDays: 1 },
  IE: { standardCents: 899, standardDays: 5, expressCents: 1799, expressDays: 2 },
  FR: { standardCents: 999, standardDays: 5, expressCents: 1999, expressDays: 2 },
  DE: { standardCents: 999, standardDays: 5, expressCents: 1999, expressDays: 2 }
};

// Delivery options and prices for a cart sent to an address.
export function shippingQuote(cart, address, isEnabled) {
  assertFlagReader(isEnabled);
  const subtotalCents = cartSubtotalCents(cart);
  if (cart.items.length === 0) {
    throw new RangeError("cannot quote shipping for an empty cart");
  }
  const country = assertAddress(address);
  const rate = RATES[country];

  let standardCents = rate.standardCents;
  if (isEnabled("free_shipping_threshold") && subtotalCents > FREE_SHIPPING_OVER_CENTS) {
    standardCents = 0;
  }

  const options = [
    { id: "standard", price: fromCents(standardCents), days: rate.standardDays }
  ];
  if (isEnabled("old_checkout_flow")) {
    options.push({ id: "express", price: fromCents(rate.expressCents), days: rate.expressDays });
  }

  const quote = { country, options };
  if (isEnabled("gift_wrap_option")) {
    quote.giftWrap = { extraDays: GIFT_WRAP_EXTRA_DAYS };
  }
  return quote;
}

function assertAddress(address) {
  if (address === null || typeof address !== "object") {
    throw new TypeError("address must be an object");
  }
  if (typeof address.postcode !== "string" || address.postcode.trim() === "") {
    throw new TypeError("address needs a postcode");
  }
  const country = typeof address.country === "string" ? address.country.trim().toUpperCase() : "";
  if (!Object.hasOwn(RATES, country)) {
    throw new RangeError(`We do not ship to ${String(address.country)}`);
  }
  return country;
}
