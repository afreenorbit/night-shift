import { assertDate, assertFlagReader } from "./cart.mjs";

const RETURN_WINDOW_DAYS = 30;
const LONG_RETURN_WINDOW_DAYS = 60;

// The last day on which an order placed on orderDate can be returned.
export function returnDeadline(orderDate, isEnabled) {
  assertFlagReader(isEnabled);
  assertDate(orderDate, "orderDate");
  const days = isEnabled("returns_window_60d") ? LONG_RETURN_WINDOW_DAYS : RETURN_WINDOW_DAYS;
  const deadline = new Date(orderDate);
  deadline.setUTCDate(deadline.getUTCDate() + days);
  return deadline;
}
