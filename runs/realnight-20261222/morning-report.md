# Morning report: shift realnight-20261222

Good evening. Here is what happened while you were away:

- 3 flags retired, 4 SonarQube janitor jobs done, 7 pull requests merged
- 1 change failed
- SonarQube quality gate on main: Passed
- Needs you: look at failed `sonar-localhost`

**3 merged · 0 blocked · 0 failed · 0 skipped** · SonarQube gate on main: **passed** · SonarQube janitor: **4 merged · 0 blocked · 1 failed**

On shift 6.0 h (17:40 to 23:40), 36 checks run, 0 restarts. Run log: `runs/realnight-20261222/shift-log.md`.

## Flags

| Flag | Kept | Outcome | Pull request | Commit on main | SonarQube PR gate | Tirion rounds | SonarQube fix rounds |
|---|---|---|---|---|---|---|---|
| `ft_pcq_token` | on | merged | [#9](https://github.com/afreenorbit/probate-caveats-frontend/pull/9) | [5ec7010](https://github.com/afreenorbit/probate-caveats-frontend/commit/5ec70108e069aaab47a76fc5a3c820ee451512e8) | passed | 1 | 0 |
| `ft_enable_webchat` | on | merged | [#10](https://github.com/afreenorbit/probate-caveats-frontend/pull/10) | [d961350](https://github.com/afreenorbit/probate-caveats-frontend/commit/d961350a878ccfa69c4d8d3e68ca768ecaa28a91) | passed | 2 | 0 |
| `ft_pcq` | on | merged | [#11](https://github.com/afreenorbit/probate-caveats-frontend/pull/11) | [1a29f87](https://github.com/afreenorbit/probate-caveats-frontend/commit/1a29f87c4fece64fbb26758aee2e5c6936ef2aae) | passed | 1 | 0 |

## SonarQube janitor

| Job | File | Outcome | Pull request | Commit on main | SonarQube PR gate | Issues fixed | Tirion rounds |
|---|---|---|---|---|---|---|---|
| `sonar-error` | `app/components/error.js` | merged | [#6](https://github.com/afreenorbit/probate-caveats-frontend/pull/6) | [7330f12](https://github.com/afreenorbit/probate-caveats-frontend/commit/7330f12beb2ab62019078b74942970ddc99262f5) | passed | 2 of 2 | 1 |
| `sonar-index` | `app/steps/ui/payment/breakdown/index.js` | merged | [#4](https://github.com/afreenorbit/probate-caveats-frontend/pull/4) | [562299e](https://github.com/afreenorbit/probate-caveats-frontend/commit/562299e592e2c94934a63c1149f2218cc609466e) | passed | 2 of 2 | 1 |
| `sonar-initSteps` | `app/core/initSteps.js` | merged | [#8](https://github.com/afreenorbit/probate-caveats-frontend/pull/8) | [63ec492](https://github.com/afreenorbit/probate-caveats-frontend/commit/63ec492e19e8091a4d92d88ec664e9143cde62bb) | passed | 1 of 1 | 1 |
| `sonar-step-utils` | `app/components/step-utils.js` | merged | [#7](https://github.com/afreenorbit/probate-caveats-frontend/pull/7) | [c61a808](https://github.com/afreenorbit/probate-caveats-frontend/commit/c61a8089f8b6ccb00981a7d6a8ce19a2df1cabcd) | passed | 1 of 1 | 1 |
| `sonar-localhost` | `app/resources/localhost-ssl/localhost.key` | failed | — | — | not published | 0 of 1 | 2 |

## SonarQube issues fixed

| Rule | Message | File | Commit on main |
|---|---|---|---|
| `javascript:S9383` | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. | `app/components/error.js:11` | [7330f12](https://github.com/afreenorbit/probate-caveats-frontend/commit/7330f12beb2ab62019078b74942970ddc99262f5) |
| `javascript:S9383` | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. | `app/components/error.js:25` | [7330f12](https://github.com/afreenorbit/probate-caveats-frontend/commit/7330f12beb2ab62019078b74942970ddc99262f5) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/payment/breakdown/index.js:33` | [562299e](https://github.com/afreenorbit/probate-caveats-frontend/commit/562299e592e2c94934a63c1149f2218cc609466e) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/payment/breakdown/index.js:34` | [562299e](https://github.com/afreenorbit/probate-caveats-frontend/commit/562299e592e2c94934a63c1149f2218cc609466e) |
| `javascript:S9383` | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. | `app/core/initSteps.js:55` | [63ec492](https://github.com/afreenorbit/probate-caveats-frontend/commit/63ec492e19e8091a4d92d88ec664e9143cde62bb) |
| `javascript:S9383` | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. | `app/components/step-utils.js:7` | [c61a808](https://github.com/afreenorbit/probate-caveats-frontend/commit/c61a8089f8b6ccb00981a7d6a8ce19a2df1cabcd) |

## What went wrong

- `ft_enable_webchat`: build round 1 failed: scope check: behaviour guard: main's own tests fail on this change. Keep the ft_enable_webchat behaviour that stays exactly as it is, and do not edit tests to fit a new behaviour. Tirion got one retry with the failures.
- `sonar-localhost`: SonarQube janitor attempt 1 failed: Tirion could not produce a clean change: no files changed; it was tried again.
- `sonar-localhost`: build round 1 failed: scope check: no files changed. Tirion got one retry with the failures.
- `sonar-localhost`: build round 2 failed: Tirion ended failed (no tirion summary line (failed, exit code 1)); scope check: no files changed.

## Needs a human

- `sonar-localhost` (failed): Tirion could not produce a clean change: no files changed. Branch: `night-shift/sonar-localhost`.

## Reviewer notes

- `sonar-localhost`: The `sonar-localhost` janitor job failed due to a lack of file changes, meaning no issues were addressed. Consequently, the change did not reach main and the merge remains held because local checks were not passed.

_We left the stubborn ones on your desk, with notes. — the night crew_
