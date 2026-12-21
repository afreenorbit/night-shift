import { assertFlagReader } from "./cart.mjs";

// Points needed to reach each loyalty tier.
const LOYALTY_TIERS = { bronze: 0, silver: 500, gold: 2000, platinum: 10000 };
const LOYALTY_TIERS_V1 = { bronze: 0, silver: 1000, gold: 5000 };

// The tier thresholds in points, lowest first.
export function tierLadder(isEnabled) {
  assertFlagReader(isEnabled);
  const v1 = isEnabled("loyalty_tiers_v1");
  const thresholds = Object.values(v1 ? LOYALTY_TIERS_V1 : LOYALTY_TIERS);
  thresholds.sort(v1 ? byPointsAscending : undefined);
  return thresholds;
}

function byPointsAscending(a, b) {
  return a - b;
}
