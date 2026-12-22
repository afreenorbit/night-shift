# Morning report: shift realapp2-20261222

Good afternoon. Here is what happened while you were away:

- 1 flag retired, 1 SonarQube janitor job done, 2 pull requests merged
- 1 change blocked, 1 failed
- SonarQube quality gate on main: Passed
- Needs you: look at blocked `sonar-index` [#4](https://github.com/afreenorbit/probate-caveats-frontend/pull/4); look at failed `sonar-localhost`

**1 merged · 0 blocked · 0 failed · 0 skipped** · SonarQube gate on main: **passed** · SonarQube janitor: **1 merged · 1 blocked · 1 failed**

On shift 0.8 h (14:30 to 15:15), 8 checks run, 0 restarts. Run log: `runs/realapp2-20261222/shift-log.md`.

## Flags

| Flag | Kept | Outcome | Pull request | Commit on main | SonarQube PR gate | Tirion rounds | SonarQube fix rounds |
|---|---|---|---|---|---|---|---|
| `ft_probate_fee_increase_2026` | on | merged | [#1](https://github.com/afreenorbit/probate-caveats-frontend/pull/1) | [1a48b0c](https://github.com/afreenorbit/probate-caveats-frontend/commit/1a48b0c53c64ba9796ae8161e849003ae0883b2c) | passed | 1 | 0 |

## SonarQube janitor

| Job | File | Outcome | Pull request | Commit on main | SonarQube PR gate | Issues fixed | Tirion rounds |
|---|---|---|---|---|---|---|---|
| `sonar-DateStep` | `app/core/steps/DateStep.js` | merged | [#3](https://github.com/afreenorbit/probate-caveats-frontend/pull/3) | [2c27c91](https://github.com/afreenorbit/probate-caveats-frontend/commit/2c27c9135d9b9f7d44c21c184bd18d4d51d09e42) | passed | 3 of 3 | 1 |
| `sonar-index` | `app/steps/ui/payment/breakdown/index.js` | blocked | [#4](https://github.com/afreenorbit/probate-caveats-frontend/pull/4) | — | passed | 0 of 2 | 1 |
| `sonar-localhost` | `app/resources/localhost-ssl/localhost.key` | failed | — | — | not published | 0 of 1 | 2 |

## SonarQube issues fixed

| Rule | Message | File | Commit on main |
|---|---|---|---|
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/core/steps/DateStep.js:26` | [2c27c91](https://github.com/afreenorbit/probate-caveats-frontend/commit/2c27c9135d9b9f7d44c21c184bd18d4d51d09e42) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/core/steps/DateStep.js:27` | [2c27c91](https://github.com/afreenorbit/probate-caveats-frontend/commit/2c27c9135d9b9f7d44c21c184bd18d4d51d09e42) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/core/steps/DateStep.js:28` | [2c27c91](https://github.com/afreenorbit/probate-caveats-frontend/commit/2c27c9135d9b9f7d44c21c184bd18d4d51d09e42) |

## What went wrong

- `sonar-index`: the SonarQube pull request gate reads pending at merge time.
- `sonar-localhost`: SonarQube janitor attempt 1 failed: Tirion could not produce a clean change: no files changed; it was tried again.
- `sonar-localhost`: build round 1 failed: scope check: no files changed. Tirion got one retry with the failures.
- `sonar-localhost`: build round 2 failed: Tirion ended failed (no tirion summary line (failed, exit code 1)); scope check: no files changed.

## Needs a human

- `sonar-index` (blocked): the SonarQube pull request gate reads pending at merge time. Branch: `night-shift/sonar-index`. Pull request: [#4](https://github.com/afreenorbit/probate-caveats-frontend/pull/4).
- `sonar-localhost` (failed): Tirion could not produce a clean change: no files changed. Branch: `night-shift/sonar-localhost`.

## Reviewer notes

- `sonar-index`: The `sonar-index` janitor job successfully resolved two code smell issues related to the use of `parseFloat`. Although the SonarQube quality gate passed, the changes have not yet reached main as the pull request remains held pending merge.
- `sonar-localhost`: The janitor job for `sonar-localhost` failed because no files were changed and the pull request did not pass local checks. As a result, the changes were not published to the main branch and no issues were resolved.

_We left the stubborn ones on your desk, with notes. — the night crew_
