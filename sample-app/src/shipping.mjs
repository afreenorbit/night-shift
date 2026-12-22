import { assertFlagReader, cartItemCount, cartSubtotalCents, fromCents } from "./cart.mjs";

const FREE_SHIPPING_OVER_CENTS = 5000;
// Gift-wrapped parcels are packed by hand and leave the warehouse a day later.
const GIFT_WRAP_EXTRA_DAYS = 1;

// Parcel weight band limits in grams.
const PARCEL_BANDS = [500, 2000, 10000, 30000];
const PARCEL_BANDS_V1 = [1000, 5000, 20000];
const byGramsAscending = (a, b) => a - b;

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
  if (subtotalCents > FREE_SHIPPING_OVER_CENTS) {
    standardCents = 0;
  }

  const options = [
    { id: "standard", price: fromCents(standardCents), days: rate.standardDays },
    { id: "express", price: fromCents(rate.expressCents), days: rate.expressDays }
  ];

  const quote = { country, options };
  quote.giftWrap = { extraDays: GIFT_WRAP_EXTRA_DAYS };
  return quote;
}

// The parcel weight band limits in grams, lightest first.
export function parcelWeightBands(isEnabled) {
  assertFlagReader(isEnabled);
  const v1 = isEnabled("parcel_bands_v1");
  const bands = [...(v1 ? PARCEL_BANDS_V1 : PARCEL_BANDS)];
  bands.sort(v1 ? byGramsAscending : undefined);
  return bands;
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
