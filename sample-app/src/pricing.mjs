import { assertFlagReader, cartSubtotalCents, fromCents } from "./cart.mjs";

// Rates in basis points (1/100 of a percent) keep the arithmetic exact.
// TODO: read the VAT rate per destination country once EU orders are taxed locally.
const VAT_RATE_BP = 2000;
const BULK_DISCOUNT_BP = 500;
const BULK_DISCOUNT_FROM_CENTS = 10000;

// Prices a cart: subtotal, discount, VAT on the discounted amount, and total.
export function priceCart(cart, isEnabled) {
  assertFlagReader(isEnabled);
  const subtotalCents = cartSubtotalCents(cart);
  const discountRateBp = discountRate(subtotalCents);

  const discountCents = roundCents(applyRate(subtotalCents, discountRateBp));
  const taxableCents = subtotalCents - discountCents;
  const vatCents = roundCents(applyRate(taxableCents, vatRate(isEnabled)));

  return {
    subtotal: fromCents(subtotalCents),
    discount: fromCents(discountCents),
    vat: fromCents(vatCents),
    total: fromCents(taxableCents + vatCents)
  };
}

function discountRate(subtotalCents) {
  return subtotalCents >= BULK_DISCOUNT_FROM_CENTS ? BULK_DISCOUNT_BP : 0;
}

function applyRate(cents, rateBp) {
  const amount = (cents * rateBp) / 10000;
  return amount;
}

// Rounds a fractional cent amount to whole cents (2 decimals of currency).
function roundCents(rawCents) {
  return roundHalfToEven(rawCents);
}

// Banker's rounding: exact halves go to the nearest even number.
function roundHalfToEven(value) {
  const floor = Math.floor(value);
  const fraction = value - floor;
  if (fraction > 0.5) {
    return floor + 1;
  }
  if (fraction < 0.5) {
    return floor;
  }
  return floor % 2 === 0 ? floor : floor + 1;
}

// The VAT rates in force before the standard rate rose to 20%, in basis points.
const LEGACY_VAT_RATES_BP = { standard: 1750, reduced: 500 };

function vatRate(isEnabled) {
  if (isEnabled("legacy_tax_table")) {
    return LEGACY_VAT_RATES_BP.standard;
  }
  return VAT_RATE_BP;
}

// The VAT bands printed in the receipt footer, lowest first, for example "0% / 5% / 20%".
const VAT_BANDS_BP = { zero: 0, reduced: 500, standard: VAT_RATE_BP };

export function vatBandsFooter(isEnabled) {
  assertFlagReader(isEnabled);
  const legacy = isEnabled("legacy_tax_table");
  const bands = Object.values(legacy ? LEGACY_VAT_RATES_BP : VAT_BANDS_BP);
  bands.sort(legacy ? byRateAscending : undefined);
  return bands.map((rateBp) => `${rateBp / 100}%`).join(" / ");
}

function byRateAscending(a, b) {
  return a - b;
}
