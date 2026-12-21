import { assertFlagReader } from "./cart.mjs";

const COUPON_PATTERN = /^SAVE([1-9]\d?)$/;

// The percentage off that a coupon code gives, or null when the code is not recognised.
export function couponPercent(code, isEnabled) {
  assertFlagReader(isEnabled);
  if (typeof code !== "string") {
    throw new TypeError("coupon code must be a string");
  }
  const match = COUPON_PATTERN.exec(code);
  return match ? Number(match[1]) : null;
}
