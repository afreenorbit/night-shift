Read docs/design.md first. Build the `sample-app/` storefront that the Night Shift crew will clean up overnight. Plain Node 22 ES modules, no dependencies, tests with `node:test`.

`sample-app/src/flags.mjs` already exists (createFlagReader). Keep it and add tests for it.

Create these modules in `sample-app/src/`, each a small but realistic piece of a shop (roughly 30-80 lines each, with input validation and clear names). Each receives `isEnabled` (from createFlagReader) as a parameter, never a global:
- `checkout.mjs`: checkoutDestination(isEnabled) and buildOrderSummary(cart, isEnabled). Uses flag `old_checkout_flow` (on: "/checkout/review"; off: "/basket/legacy").
- `pricing.mjs`: priceCart(cart, isEnabled) with VAT and a discount. Uses `rounding_v2` (on: banker's rounding to 2 decimals; off: Math.round to 2 decimals) and `holiday_discount_2025` (always off; when on applies 10% off).
- `search.mjs`: searchProducts(products, query, isEnabled). Uses `fuzzy_search` (on: case-insensitive substring match on name and tags; off: exact name match), used via a negated check `if (!isEnabled("fuzzy_search"))` somewhere.
- `shipping.mjs`: shippingQuote(cart, address, isEnabled). Uses `free_shipping_threshold` (on: free over 50.00) and also `old_checkout_flow` (on: express option offered).
- `notifications.mjs`: orderEmail(order, isEnabled). Uses `new_email_templates` (on: new subject format) and `guildgate_kill_switch` (if on, returns null: no email).
- `recommendations.mjs`: recommend(products, cart, isEnabled). Uses `ml_recommendations` (still has segment overrides, so it stays).

Create `sample-app/flags/approvals.json` with `environments: ["staging", "production"]` and a `flags` array. Each flag: name, type "boolean", retirementApproved (boolean), approvedAfterMinutes (number or null), states per environment ({enabled, segmentOverrides, identityOverrides}). Values:
- old_checkout_flow: on everywhere, approved, after 0
- rounding_v2: on everywhere, approved, after 45
- holiday_discount_2025: off everywhere, approved, after 90
- fuzzy_search: on everywhere, approved, after 150
- free_shipping_threshold: on everywhere, approved, after 210
- new_email_templates: on everywhere, approved, after 270
- ml_recommendations: on in staging, off in production with 2 segment overrides, approved after 120 (must be skipped: inconsistent)
- checkout_v2: not used in code, not approved, after null
- guildgate_kill_switch: off everywhere, not approved (control flag)

Create `sample-app/src/flag-states.mjs` that loads the production states from approvals.json into a { name: enabled } map (use `import.meta.url` and fs, no JSON import assertions).

Write behaviour tests in `sample-app/test/*.test.mjs` for every module. The tests must describe the CURRENT production behaviour (call each function with the production flag states) so that they keep passing after a flag is removed and its production branch is kept. Add a few tests with explicit flag maps where the behaviour differs, but name them "legacy behaviour (flag ...)" so a cleanup can delete them together with the flag. Run `node --test sample-app/test` and make it pass. Do not change files outside `sample-app/`.
