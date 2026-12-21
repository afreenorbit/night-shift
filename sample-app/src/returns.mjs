import { assertDate, assertFlagReader } from "./cart.mjs";

const LONG_RETURN_WINDOW_DAYS = 60;

// The last day on which an order placed on orderDate can be returned.
export function returnDeadline(orderDate, isEnabled) {
  assertFlagReader(isEnabled);
  assertDate(orderDate, "orderDate");
  const deadline = new Date(orderDate);
  deadline.setUTCDate(deadline.getUTCDate() + LONG_RETURN_WINDOW_DAYS);
  return deadline;
}
