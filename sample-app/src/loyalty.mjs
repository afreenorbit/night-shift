import { assertFlagReader } from "./cart.mjs";

// Points needed to reach each loyalty tier.
const LOYALTY_TIERS = { bronze: 0, silver: 500, gold: 2000, platinum: 10000 };

// The tier thresholds in points, ordered as text rather than by value.
export function tierLadder(isEnabled) {
  assertFlagReader(isEnabled);
  const thresholds = Object.values(LOYALTY_TIERS);
  thresholds.sort((a, b) => String(a).localeCompare(String(b)));
  return thresholds;
}
