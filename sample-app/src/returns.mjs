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

// What the customer is told about the cost of sending a return back.
export function returnLabelOffer(isEnabled) {
  assertFlagReader(isEnabled);
  if (isEnabled("free_returns_label")) {
    return { freeLabel: true, message: "Free returns: we email you a prepaid label." };
  }
  return { freeLabel: false, message: "You pay the postage for your return." };
}

// The return deadline and the label offer shown on the returns page.
export function returnSummary(orderDate, isEnabled) {
  return { deadline: returnDeadline(orderDate, isEnabled), label: returnLabelOffer(isEnabled) };
}
