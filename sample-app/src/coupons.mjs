import { assertFlagReader } from "./cart.mjs";

const COUPON_PATTERN = /^SAVE([1-9]\d?)$/;
// Also matches the hyphenated codes printed on older leaflets, for example SAVE-10.
const OLD_OR_CURRENT_COUPON_PATTERN = /^SAVE-?([1-9]\d?)$/;

// The percentage off that a coupon code gives, or null when the code is not recognised.
export function couponPercent(code, isEnabled) {
  assertFlagReader(isEnabled);
  if (typeof code !== "string") {
    throw new TypeError("coupon code must be a string");
  }
  const pattern = isEnabled("legacy_coupon_format") ? OLD_OR_CURRENT_COUPON_PATTERN : COUPON_PATTERN;
  const match = pattern.exec(code);
  return match ? Number(match[1]) : null;
}
