# Seeded SonarQube issues

These maintainability issues were **planted on purpose** in `sample-app/src` so that `main` keeps a passing
SonarQube gate but still has open issues for the SonarQube janitor (`src/janitor-workflow.mjs`) to fix when no
flag retirement is due. They are ordinary code a team might write, and none of them changes behaviour.

| # | File | Line | Planted pattern | Sonar rule (JavaScript, Sonar way) | Severity / type |
|---|---|---|---|---|---|
| 1 | `sample-app/src/checkout.mjs` | 7 (duplicate of the import on lines 1-6) | A second `import { fromCents, lineTotalCents } from "./cart.mjs"` next to the first import from the same module | S3863 Imports from the same modules should be merged | MINOR code smell |
| 2 | `sample-app/src/notifications.mjs` | 33-37 (`hasCustomerName`) | `if (cond) { return true; } else { return false; }` instead of `return cond;` | S1126 Return of boolean expressions should not be wrapped into an "if-then-else" statement | MINOR code smell |
| 3 | `sample-app/src/pricing.mjs` | 4 | `// TODO: read the VAT rate per destination country once EU orders are taxed locally.` | S1135 Track uses of "TODO" tags | INFO code smell |
| 4 | `sample-app/src/pricing.mjs` | 37-38 (`applyRate`) | `const amount = (cents * rateBp) / 10000; return amount;` | S1488 Local variables should not be declared and then immediately returned or thrown | MINOR code smell |
| 5 | `sample-app/src/shipping.mjs` | 1 | `cartItemCount` imported from `./cart.mjs` but never used | S1128 Unnecessary imports should be removed | MINOR code smell |

Five issues across four files. SonarQube may report S3863 on both import lines of `checkout.mjs`, so the janitor
can see five or six open issues.

## Why they are safe

- **Behaviour-neutral.** Each one is a pure refactoring away from the clean version: the merged import, `return cond;`,
  an immediate `return`, deleting the comment, deleting the unused import. Results, exports and errors stay the same.
- **Covered by tests** (`node --test sample-app/test/*.test.mjs`, every file at 100% line coverage):
  - `checkout.mjs`: `fromCents` and `lineTotalCents` run in every `buildOrderSummary` test (`sample-app/test/checkout.test.mjs`).
  - `notifications.mjs`: both branches of `hasCustomerName` run: "builds the order confirmation email" (with a name)
    and "greets customers without a name generically" (without one) in `sample-app/test/notifications.test.mjs`.
  - `pricing.mjs`: `applyRate` runs for the discount and the VAT in every `priceCart` test (`sample-app/test/pricing.test.mjs`).
  - `shipping.mjs` and the TODO comment have no runtime effect; `shippingQuote` stays fully covered by `sample-app/test/shipping.test.mjs`.
- **Not bugs, vulnerabilities or security hotspots, and nothing MAJOR or above**, so the gate on `main` keeps passing.
  Sample-app line coverage stays near 97.5%.

## Planted for the rejection demo (21 Dec 2026)

To show the crew refusing a change SonarQube does not accept, one more issue was planted on purpose. It sits **inside** the
`gift_wrap_option` branch of `sample-app/src/shipping.mjs`, which the crew keeps when it retires the flag:

| File | Planted pattern | Sonar rule |
|---|---|---|
| `sample-app/src/shipping.mjs` (in the `if (isEnabled("gift_wrap_option"))` block) | `// TODO: ask the courier whether gift-wrapped parcels can still make the express cut-off.` | S1135 Track uses of "TODO" tags (INFO code smell) |

Retiring the flag moves that line out of the `if` block, so it becomes new code in the crew's pull request. The local checks
(scope, flag name gone, `npm test`) cannot see it; only SonarQube's pull request analysis can. The crew merges only a pull
request with a passing gate **and no open issues**, so this one has to go back to Tirion first. It is a comment, so it
changes no behaviour.
