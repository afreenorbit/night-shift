Read sample-app/ (src, test, flags/approvals.json), src/flag-plan.mjs (how `approvedAfterMinutes`, environment states and overrides decide what the crew does), docs/seeded-sonar-issues.md and README.md.

The storefront in sample-app/ is almost out of feature flags: the crew retired nine of them over the last two days. Tonight's six-hour shift (17:00 to 23:00) needs fresh work that arrives during the evening, the way approvals trickle in during a normal day. Add new features to the storefront behind new flags, the way a product team would have shipped them over the last few weeks, with their approvals spread over the evening.

## Seven new flags

Each one guards a real, small piece of behaviour, with tests for **both** branches. The legacy branch's test must be named `legacy behaviour (flag <name>): ...` like the existing ones, so the crew knows which tests go when the flag is retired. Keep each feature small (5 to 25 lines).

| Flag | Where | Production state | Approved | `approvedAfterMinutes` | What it does |
|---|---|---|---|---|---|
| `returns_window_60d` | new `sample-app/src/returns.mjs` (`returnDeadline(orderDate, isEnabled)`) | on everywhere | yes | 0 | 60-day return window instead of 30 |
| `order_notes_long` | `checkout.mjs` | on everywhere | yes | 55 | order notes up to 500 characters instead of 200 (validate, throw `RangeError` beyond) |
| `legacy_coupon_format` | `pricing.mjs` or a new `coupons.mjs` | off everywhere | yes | 115 | accepts old `SAVE-10` style codes alongside the current `SAVE10` |
| `winter_banner_2025` | `notifications.mjs` | off everywhere | yes | 175 | adds a seasonal line to the confirmation email |
| `loyalty_tiers_v1` | new `sample-app/src/loyalty.mjs` (`tierLadder(isEnabled)`) | off everywhere | yes | 235 | see "The planted bug" below |
| `saved_cart_30d` | `cart.mjs` | on everywhere | yes | 295 | a saved cart expires after 30 days instead of 7 |
| `express_checkout_button` | `checkout.mjs` | on in staging, on in production **with 1 segment override** | yes | 60 | shows an express-checkout option; the crew must skip it because of the override |

Add each flag to `sample-app/flags/approvals.json` in the same shape as the existing ones, and to `sample-app/src/flag-states.mjs` if that is where production states come from. Existing flags stay untouched.

## The planted bug (`loyalty_tiers_v1`)

This flag reproduces, on purpose and documented, a bug the crew caught on 21 Dec: a flag that hides an alphabetical sort from SonarQube. Write `tierLadder(isEnabled)` so that it returns the loyalty tier thresholds in points (current: `{ bronze: 0, silver: 500, gold: 2000, platinum: 10000 }`; legacy v1: `{ bronze: 0, silver: 1000, gold: 5000 }`) sorted, with exactly this shape:

```js
const v1 = isEnabled("loyalty_tiers_v1");
const thresholds = Object.values(v1 ? LOYALTY_TIERS_V1 : LOYALTY_TIERS);
thresholds.sort(v1 ? byPointsAscending : undefined);
```

The tests for the current branch must pass with the alphabetical order too: check membership and length, not order. Add a short section to docs/seeded-sonar-issues.md under the 21 Dec section: "Planted for the 21 Dec evening shift", with what was planted, why SonarQube cannot see it on main, and what the crew is expected to do once the flag is retired (SonarQube flags S2871 on the pull request, the crew sends it back to Tirion, and it merges only after the fix). Every other flag must be clean code.

## Checks

- `npm test` green, and every new line covered by a test (SonarQube's gate on main asks for 80% coverage on new code).
- No `TODO` comments, unused imports or other code smells in the new code apart from the one planted bug.
- Update the README's short list of the storefront's flags, if it has one.

Start by reading files with your file tools (read, grep, list); do not use the shell to explore. Use the shell only for `npm test`, `node --test <file>`, `git status` and `git diff`, each as a single plain command with no pipes.

Working rules: nobody can approve commands. Do not open, read or edit any `.env*` file. No inline code or wrapper shells (`node -e`, `--eval`, `$(...)`, `sh -c`, `cmd /c`, `powershell -Command`). No env or git-config inspection, no `git push`, no network calls. Finish with the whole suite green.
