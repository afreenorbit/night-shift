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

**First attempt, did not work.** A `// TODO` (S1135) was planted inside the `gift_wrap_option` block of
`sample-app/src/shipping.mjs`. The crew retired the flag (PR #7) and SonarQube passed it with 0 issues. A throwaway
probe pull request (#8, closed unmerged) showed why: this project's SonarQube Cloud profile raises bugs and
vulnerabilities but none of the minor code smells in the table above, so nothing was there to catch. The leftover
comment was removed afterwards.

**Second attempt: a bug the flag hides from SonarQube.** The same probe showed that SonarQube raises S2871 (CRITICAL
bug, "Provide a compare function to avoid sorting elements alphabetically") on a bare `.sort()` of numbers, but not on
`.sort(flag ? compare : undefined)`. So `vatBandsFooter` in `sample-app/src/pricing.mjs` was added with exactly that
shape:

```js
const legacy = isEnabled("legacy_tax_table");
const bands = Object.values(legacy ? LEGACY_VAT_RATES_BP : VAT_BANDS_BP);
bands.sort(legacy ? byRateAscending : undefined);
```

With the flag off, as in production, the current bands sort alphabetically, so the footer reads `0% / 20% / 5%` instead
of lowest first. The test only checks that every band is listed, so `npm test` passes. That is a real latent bug which
neither the tests nor SonarQube can see on `main`. Retiring `legacy_tax_table` (kept off) turns the line into a plain
`bands.sort()`. That is new code in the crew's pull request, where SonarQube can flag it and fail the gate, and the crew
must send it back to Tirion before anything merges.

### Planted for the 21 Dec evening shift

**What.** The same bug as above, on purpose, behind the new flag `loyalty_tiers_v1` (off everywhere, approved 235
minutes into the shift). `tierLadder` in `sample-app/src/loyalty.mjs` should return the thresholds lowest first:

```js
const v1 = isEnabled("loyalty_tiers_v1");
const thresholds = Object.values(v1 ? LOYALTY_TIERS_V1 : LOYALTY_TIERS);
thresholds.sort(v1 ? byPointsAscending : undefined);
```

With the flag off the current thresholds sort alphabetically: `0, 10000, 2000, 500`. The test of the current branch
checks only membership and length, so `npm test` passes.

**Why SonarQube cannot see it on `main`.** S2871 is raised on a bare `.sort()` of numbers, and this call passes an
argument, `v1 ? byPointsAscending : undefined`.

**What the crew is expected to do.** Retiring the flag leaves a plain `thresholds.sort()` as new code in the pull
request. SonarQube should flag S2871 and fail the gate, the crew sends the issue back to Tirion, and the pull request
merges only after the fix. The other six flags added for this shift have no planted issue.

## Planted for the 22 Dec live kill shift

**What.** The same bug again, behind the new flag `parcel_bands_v1` (off in staging and production, approved 0 minutes
into the shift). `parcelWeightBands` in `sample-app/src/shipping.mjs` should return the band limits in grams, lightest
first (current `[500, 2000, 10000, 30000]`, legacy v1 `[1000, 5000, 20000]`):

```js
const v1 = isEnabled("parcel_bands_v1");
const bands = [...(v1 ? PARCEL_BANDS_V1 : PARCEL_BANDS)];
bands.sort(v1 ? byGramsAscending : undefined);
```

With the flag off the current bands sort alphabetically: `10000, 2000, 30000, 500`. The test of the current branch checks
only membership and length, so `npm test` passes. The legacy test (`legacy behaviour (flag parcel_bands_v1): ...`) checks
the order of the v1 bands.

**Why SonarQube cannot see it on `main`.** S2871 is raised on a bare `.sort()` of numbers, and this call passes an
argument, `v1 ? byGramsAscending : undefined`.

**What the crew is expected to do.** Retiring the flag leaves a plain `bands.sort()` as new code in the pull request.
SonarQube should flag S2871 and fail the gate, and the crew sends the issue back to Tirion. If Tirion changes a test while
fixing it (for example to assert the order), the crew's guard may hold the repair for a person instead of pushing it.
The other three flags added for this shift (`gift_message_120`, `free_returns_label`, `search_min_two_chars`) are clean
code with no planted issue.
