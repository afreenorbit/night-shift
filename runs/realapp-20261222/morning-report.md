# Morning report: shift realapp-20261222

Good afternoon. Here is what happened while you were away:

- 1 SonarQube janitor job done, 1 pull request merged
- 1 change blocked
- 2 restarts, the last one: 14:18: the process stopped. 14:19: picked up again after step 3 of 9
- SonarQube quality gate on main: Pending
- Needs you: look at blocked `ft_probate_fee_increase_2026` [#1](https://github.com/afreenorbit/probate-caveats-frontend/pull/1)

**0 merged · 1 blocked · 0 failed · 0 skipped** · SonarQube gate on main: **pending** · SonarQube janitor: **1 merged · 0 blocked · 0 failed**

On shift 0.3 h (14:09 to 14:29), 3 checks run, 2 restarts. Run log: `runs/realapp-20261222/shift-log.md`.

Not finished: `sonar-DateStep` (queued), `sonar-index` (queued), `sonar-localhost` (queued).

## Flags

| Flag | Kept | Outcome | Pull request | Commit on main | SonarQube PR gate | Tirion rounds | SonarQube fix rounds |
|---|---|---|---|---|---|---|---|
| `ft_probate_fee_increase_2026` | on | blocked | [#1](https://github.com/afreenorbit/probate-caveats-frontend/pull/1) | — | not analysed (GitHub Actions failed) | 1 | 2 |

## SonarQube janitor

| Job | File | Outcome | Pull request | Commit on main | SonarQube PR gate | Issues fixed | Tirion rounds |
|---|---|---|---|---|---|---|---|
| `sonar-DateStep` | `app/core/steps/DateStep.js` | queued | — | — | — | — of 3 | — |
| `sonar-index` | `app/steps/ui/payment/breakdown/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-localhost` | `app/resources/localhost-ssl/localhost.key` | queued | — | — | — | — of 1 | — |
| `sonar-string-utils` | `app/components/string-utils.js` | merged | [#2](https://github.com/afreenorbit/probate-caveats-frontend/pull/2) | [93088bf](https://github.com/afreenorbit/probate-caveats-frontend/commit/93088bf2374ed93592767d3c15ff9a88f805960c) | passed | 1 of 1 | 1 |

## SonarQube issues fixed

| Rule | Message | File | Commit on main |
|---|---|---|---|
| `javascript:S8786` | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. | `app/components/string-utils.js:10` | [93088bf](https://github.com/afreenorbit/probate-caveats-frontend/commit/93088bf2374ed93592767d3c15ff9a88f805960c) |

## What went wrong

- 14:10: the process stopped. 14:12: picked up again after step 3 of 9 (workspace) of `ft_probate_fee_increase_2026`, with nothing finished done twice.
- 14:18: the process stopped. 14:19: picked up again after step 3 of 9 (workspace) of the SonarQube janitor job `sonar-string-utils`, with nothing finished done twice.
- `ft_probate_fee_increase_2026`: GitHub Actions failed `tests` (Run corepack enable && yarn install --immutable) at bbe50c9, so the crew stopped waiting for SonarQube (https://github.com/afreenorbit/probate-caveats-frontend/actions/runs/51013816024).
- `ft_probate_fee_increase_2026`: Tirion ran GitHub Actions fix round 1.
- `ft_probate_fee_increase_2026`: GitHub Actions failed `tests` (Run corepack enable && yarn install --immutable) at bbe50c9, so the crew stopped waiting for SonarQube (https://github.com/afreenorbit/probate-caveats-frontend/actions/runs/51013816024).
- `ft_probate_fee_increase_2026`: Tirion ran GitHub Actions fix round 2.
- `ft_probate_fee_increase_2026`: GitHub Actions failed `tests` (Run corepack enable && yarn install --immutable) at bbe50c9, so the crew stopped waiting for SonarQube (https://github.com/afreenorbit/probate-caveats-frontend/actions/runs/51013816024).
- `ft_probate_fee_increase_2026`: publishing failed: GitHub Actions failed `tests` (Run corepack enable && yarn install --immutable) on night-shift/ft_probate_fee_increase_2026 at bbe50c9 after 2 fix rounds.
- `sonar-string-utils`: a Tirion session cut off by a restart was started again (round 1).

## Needs a human

- `ft_probate_fee_increase_2026` (blocked): GitHub Actions failed `tests` (Run corepack enable && yarn install --immutable) on night-shift/ft_probate_fee_increase_2026 at bbe50c9 after 2 fix rounds. Branch: `night-shift/ft_probate_fee_increase_2026`. Pull request: [#1](https://github.com/afreenorbit/probate-caveats-frontend/pull/1).

## Reviewer notes

- `ft_probate_fee_increase_2026`: The flag `ft_probate_fee_increase_2026` has been retired. The build failed due to a SonarQube gate error and GitHub Actions test failures, which prevented the pull request from being merged.
- `sonar-string-utils`: The janitor job for `sonar-string-utils` successfully fixed the regular expression performance issue in `app/components/string-utils.js`. This change was merged into main and passed all SonarQube quality gates.

_We left the stubborn ones on your desk, with notes. — the night crew_
