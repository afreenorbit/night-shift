export function checkoutDestination(isFlagEnabled) {
  if (isFlagEnabled("old_checkout_flow")) {
    return "/checkout/review";
  }
  return "/basket/legacy";
}
