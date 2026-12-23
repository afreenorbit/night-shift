# Morning report: shift realapp2-20261223

Good evening. Here is what happened while you were away:

- 20 SonarQube janitor jobs done, 20 pull requests merged
- 1 change blocked, 2 failed
- 14:20: the process stopped. 14:20: picked up again after step 3 of 9
- SonarQube quality gate on main: Failed
- Needs you: fix the failing SonarQube gate on main (new_duplicated_lines_density); look at blocked `ft_will_condition` [#28](https://github.com/afreenorbit/probate-frontend/pull/28); look at failed `ft_excepted_estates`; look at failed `sonar-localhost-1223-0849`

**0 merged · 1 blocked · 1 failed · 4 skipped** · SonarQube gate on main: **failed** · SonarQube janitor: **20 merged · 0 blocked · 1 failed**

On shift 6.0 h (14:19 to 20:19), 31 checks run, 1 restart. Run log: `runs/realapp2-20261223/shift-log.md`.

Not finished: `ft_stop_ihtonline` (queued), `sonar-DateValidation-1223-0849` (queued), `sonar-DetectDataChange-1223-0849` (queued), `sonar-DocumentUpload-1223-0849` (queued).

## Flags

| Flag | Kept | Outcome | Pull request | Commit on main | SonarQube PR gate | Tirion rounds | SonarQube fix rounds |
|---|---|---|---|---|---|---|---|
| `ft_will_condition` | on | blocked | [#28](https://github.com/afreenorbit/probate-frontend/pull/28) | — | passed | 2 | 0 |
| `ft_excepted_estates` | on | failed | — | — | not published | 2 | 0 |
| `ft_stop_ihtonline` | on | queued | — | — | — | — | — |

Skipped, never touched:

- `ft_pcq`: already removed from the code
- `ft_pcq_token`: already removed from the code
- `ft_newfee_register_code`: already removed from the code
- `ft_probate_fee_increase_2026`: already removed from the code

## SonarQube janitor

| Job | File | Outcome | Pull request | Commit on main | SonarQube PR gate | Issues fixed | Tirion rounds | SonarQube fix rounds |
|---|---|---|---|---|---|---|---|---|
| `sonar-AdditionalExecutorInvite-1223-0849` | `app/utils/AdditionalExecutorInvite.js` | merged | [#48](https://github.com/afreenorbit/probate-frontend/pull/48) | [256e83d](https://github.com/afreenorbit/probate-frontend/commit/256e83d7384093ca35aaec88fe26994545491a96) | passed | 1 of 1 | 1 | 0 |
| `sonar-DateValidation-1223-0849` | `app/utils/DateValidation.js` | queued | — | — | — | — of 3 | — | — |
| `sonar-DetectDataChange-1223-0849` | `app/wrappers/DetectDataChange.js` | queued | — | — | — | — of 1 | — | — |
| `sonar-DocumentUpload-1223-0849` | `app/utils/DocumentUpload.js` | queued | — | — | — | — of 2 | — | — |
| `sonar-index-1223-0849` | `app/steps/ui/executors/alias/index.js` | merged | [#29](https://github.com/afreenorbit/probate-frontend/pull/29) | [1346c6e](https://github.com/afreenorbit/probate-frontend/commit/1346c6e1bc71253e3b1e42068921d48373cf186f) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-10` | `app/steps/ui/iht/ihtestatevalues/index.js` | merged | [#38](https://github.com/afreenorbit/probate-frontend/pull/38) | [e1ef539](https://github.com/afreenorbit/probate-frontend/commit/e1ef539053170a10ac1e4db900c7fe5083bfb77f) | passed | 3 of 3 | 1 | 0 |
| `sonar-index-1223-0849-11` | `app/steps/ui/iht/paper/index.js` | merged | [#39](https://github.com/afreenorbit/probate-frontend/pull/39) | [1bd8c13](https://github.com/afreenorbit/probate-frontend/commit/1bd8c136362962e9b33b0c116041995587b38f09) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-12` | `app/steps/ui/iht/probateestatevalues/index.js` | merged | [#40](https://github.com/afreenorbit/probate-frontend/pull/40) | [bd032c6](https://github.com/afreenorbit/probate-frontend/commit/bd032c6b9c2c7e8175fd70d9bf97feaa4d9d9bdd) | passed | 3 of 3 | 1 | 0 |
| `sonar-index-1223-0849-13` | `app/steps/ui/iht/value/index.js` | merged | [#41](https://github.com/afreenorbit/probate-frontend/pull/41) | [2578d43](https://github.com/afreenorbit/probate-frontend/commit/2578d43f9c245c61833590f2750958aa5071a3d8) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-14` | `app/steps/ui/iht/valueassetsoutside/index.js` | merged | [#42](https://github.com/afreenorbit/probate-frontend/pull/42) | [a43bc6a](https://github.com/afreenorbit/probate-frontend/commit/a43bc6a6c5ebf9f4f80a48ff3c234d118651573b) | passed | 1 of 1 | 1 | 0 |
| `sonar-index-1223-0849-15` | `app/steps/ui/payment/breakdown/index.js` | merged | [#43](https://github.com/afreenorbit/probate-frontend/pull/43) | [bbab60c](https://github.com/afreenorbit/probate-frontend/commit/bbab60c0a28c63303fe7080252950a87c2282675) | passed | 1 of 1 | 1 | 0 |
| `sonar-index-1223-0849-16` | `app/steps/ui/pin/signin/index.js` | merged | [#44](https://github.com/afreenorbit/probate-frontend/pull/44) | [70939f2](https://github.com/afreenorbit/probate-frontend/commit/70939f29f8c709fd4c52258c4b42f322378a92da) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-17` | `app/steps/ui/stoppage/index.js` | merged | [#45](https://github.com/afreenorbit/probate-frontend/pull/45) | [b8ffece](https://github.com/afreenorbit/probate-frontend/commit/b8ffeceabb83c14e763e60d5e9a01261230c79d5) | passed | 1 of 1 | 1 | 0 |
| `sonar-index-1223-0849-18` | `app/steps/ui/verify/verifydod/index.js` | merged | [#46](https://github.com/afreenorbit/probate-frontend/pull/46) | [6306229](https://github.com/afreenorbit/probate-frontend/commit/63062299c1bd1473cdbb4f331f052c7c27119fd2) | passed | 3 of 3 | 1 | 0 |
| `sonar-index-1223-0849-19` | `app/steps/ui/will/codicilsnumber/index.js` | merged | [#47](https://github.com/afreenorbit/probate-frontend/pull/47) | [59f4487](https://github.com/afreenorbit/probate-frontend/commit/59f448733b1c70525dcf25d06a667ec3ebb5b539) | passed | 1 of 1 | 1 | 0 |
| `sonar-index-1223-0849-2` | `app/steps/ui/executors/coapplicantadopteddeceasedin/index.js` | merged | [#30](https://github.com/afreenorbit/probate-frontend/pull/30) | [c498fe1](https://github.com/afreenorbit/probate-frontend/commit/c498fe150ae0f43f612dc2574b49de17f23042d8) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-3` | `app/steps/ui/executors/coapplicantadopteddeceasedout/index.js` | merged | [#31](https://github.com/afreenorbit/probate-frontend/pull/31) | [69d25b6](https://github.com/afreenorbit/probate-frontend/commit/69d25b652f05c7a640ac7a69564c1beaa97cc8d5) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-4` | `app/steps/ui/executors/coapplicantadoptiondeceasedplace/index.js` | merged | [#32](https://github.com/afreenorbit/probate-frontend/pull/32) | [d289c92](https://github.com/afreenorbit/probate-frontend/commit/d289c92b7ae4cf1128341c41af90d33c3454abd0) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-5` | `app/steps/ui/executors/coapplicantemail/index.js` | merged | [#33](https://github.com/afreenorbit/probate-frontend/pull/33) | [06b58dd](https://github.com/afreenorbit/probate-frontend/commit/06b58dd7b1342fbbc877dea752258e7583589f55) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-6` | `app/steps/ui/executors/coapplicantname/index.js` | merged | [#34](https://github.com/afreenorbit/probate-frontend/pull/34) | [915308f](https://github.com/afreenorbit/probate-frontend/commit/915308fed66d9831ffdac4ff9165059d3fa9205d) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-7` | `app/steps/ui/executors/contactdetails/index.js` | merged | [#35](https://github.com/afreenorbit/probate-frontend/pull/35) | [957ef2b](https://github.com/afreenorbit/probate-frontend/commit/957ef2b043dbf8c8e3b0b243122899c5fb1c0464) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-8` | `app/steps/ui/executors/currentname/index.js` | merged | [#36](https://github.com/afreenorbit/probate-frontend/pull/36) | [393f2c8](https://github.com/afreenorbit/probate-frontend/commit/393f2c8fe31e72dde39e5db819a61d478937b744) | passed | 2 of 2 | 1 | 0 |
| `sonar-index-1223-0849-9` | `app/steps/ui/executors/currentnamereason/index.js` | merged | [#37](https://github.com/afreenorbit/probate-frontend/pull/37) | [69befda](https://github.com/afreenorbit/probate-frontend/commit/69befda6cf06362834ce2de85a807829c1daf47f) | passed | 2 of 2 | 1 | 0 |
| `sonar-localhost-1223-0849` | `app/resources/localhost-ssl/localhost.key` | failed | — | — | not published | 0 of 1 | 2 | 0 |

## SonarQube issues fixed

| Rule | Message | File | Commit on main |
|---|---|---|---|
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/utils/AdditionalExecutorInvite.js:47` | [256e83d](https://github.com/afreenorbit/probate-frontend/commit/256e83d7384093ca35aaec88fe26994545491a96) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/executors/alias/index.js:17` | [1346c6e](https://github.com/afreenorbit/probate-frontend/commit/1346c6e1bc71253e3b1e42068921d48373cf186f) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/executors/alias/index.js:18` | [1346c6e](https://github.com/afreenorbit/probate-frontend/commit/1346c6e1bc71253e3b1e42068921d48373cf186f) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/ihtestatevalues/index.js:29` | [e1ef539](https://github.com/afreenorbit/probate-frontend/commit/e1ef539053170a10ac1e4db900c7fe5083bfb77f) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/ihtestatevalues/index.js:30` | [e1ef539](https://github.com/afreenorbit/probate-frontend/commit/e1ef539053170a10ac1e4db900c7fe5083bfb77f) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/ihtestatevalues/index.js:39` | [e1ef539](https://github.com/afreenorbit/probate-frontend/commit/e1ef539053170a10ac1e4db900c7fe5083bfb77f) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/paper/index.js:28` | [1bd8c13](https://github.com/afreenorbit/probate-frontend/commit/1bd8c136362962e9b33b0c116041995587b38f09) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/paper/index.js:29` | [1bd8c13](https://github.com/afreenorbit/probate-frontend/commit/1bd8c136362962e9b33b0c116041995587b38f09) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/probateestatevalues/index.js:25` | [bd032c6](https://github.com/afreenorbit/probate-frontend/commit/bd032c6b9c2c7e8175fd70d9bf97feaa4d9d9bdd) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/probateestatevalues/index.js:44` | [bd032c6](https://github.com/afreenorbit/probate-frontend/commit/bd032c6b9c2c7e8175fd70d9bf97feaa4d9d9bdd) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/probateestatevalues/index.js:45` | [bd032c6](https://github.com/afreenorbit/probate-frontend/commit/bd032c6b9c2c7e8175fd70d9bf97feaa4d9d9bdd) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/value/index.js:24` | [2578d43](https://github.com/afreenorbit/probate-frontend/commit/2578d43f9c245c61833590f2750958aa5071a3d8) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/value/index.js:25` | [2578d43](https://github.com/afreenorbit/probate-frontend/commit/2578d43f9c245c61833590f2750958aa5071a3d8) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/iht/valueassetsoutside/index.js:24` | [a43bc6a](https://github.com/afreenorbit/probate-frontend/commit/a43bc6a6c5ebf9f4f80a48ff3c234d118651573b) |
| `javascript:S7773` | Prefer `Number.parseFloat` over `parseFloat`. | `app/steps/ui/payment/breakdown/index.js:133` | [bbab60c](https://github.com/afreenorbit/probate-frontend/commit/bbab60c0a28c63303fe7080252950a87c2282675) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/pin/signin/index.js:28` | [70939f2](https://github.com/afreenorbit/probate-frontend/commit/70939f29f8c709fd4c52258c4b42f322378a92da) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/pin/signin/index.js:28` | [70939f2](https://github.com/afreenorbit/probate-frontend/commit/70939f29f8c709fd4c52258c4b42f322378a92da) |
| `javascript:S8786` | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. | `app/steps/ui/stoppage/index.js:44` | [b8ffece](https://github.com/afreenorbit/probate-frontend/commit/b8ffeceabb83c14e763e60d5e9a01261230c79d5) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/verify/verifydod/index.js:67` | [6306229](https://github.com/afreenorbit/probate-frontend/commit/63062299c1bd1473cdbb4f331f052c7c27119fd2) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/verify/verifydod/index.js:67` | [6306229](https://github.com/afreenorbit/probate-frontend/commit/63062299c1bd1473cdbb4f331f052c7c27119fd2) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/verify/verifydod/index.js:67` | [6306229](https://github.com/afreenorbit/probate-frontend/commit/63062299c1bd1473cdbb4f331f052c7c27119fd2) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/will/codicilsnumber/index.js:25` | [59f4487](https://github.com/afreenorbit/probate-frontend/commit/59f448733b1c70525dcf25d06a667ec3ebb5b539) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/executors/coapplicantadopteddeceasedin/index.js:17` | [c498fe1](https://github.com/afreenorbit/probate-frontend/commit/c498fe150ae0f43f612dc2574b49de17f23042d8) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/executors/coapplicantadopteddeceasedin/index.js:18` | [c498fe1](https://github.com/afreenorbit/probate-frontend/commit/c498fe150ae0f43f612dc2574b49de17f23042d8) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/executors/coapplicantadopteddeceasedout/index.js:17` | [69d25b6](https://github.com/afreenorbit/probate-frontend/commit/69d25b652f05c7a640ac7a69564c1beaa97cc8d5) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/executors/coapplicantadopteddeceasedout/index.js:18` | [69d25b6](https://github.com/afreenorbit/probate-frontend/commit/69d25b652f05c7a640ac7a69564c1beaa97cc8d5) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/executors/coapplicantadoptiondeceasedplace/index.js:17` | [d289c92](https://github.com/afreenorbit/probate-frontend/commit/d289c92b7ae4cf1128341c41af90d33c3454abd0) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/executors/coapplicantadoptiondeceasedplace/index.js:18` | [d289c92](https://github.com/afreenorbit/probate-frontend/commit/d289c92b7ae4cf1128341c41af90d33c3454abd0) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/executors/coapplicantemail/index.js:21` | [06b58dd](https://github.com/afreenorbit/probate-frontend/commit/06b58dd7b1342fbbc877dea752258e7583589f55) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/executors/coapplicantemail/index.js:22` | [06b58dd](https://github.com/afreenorbit/probate-frontend/commit/06b58dd7b1342fbbc877dea752258e7583589f55) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/executors/coapplicantname/index.js:27` | [915308f](https://github.com/afreenorbit/probate-frontend/commit/915308fed66d9831ffdac4ff9165059d3fa9205d) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/executors/coapplicantname/index.js:28` | [915308f](https://github.com/afreenorbit/probate-frontend/commit/915308fed66d9831ffdac4ff9165059d3fa9205d) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/executors/contactdetails/index.js:21` | [957ef2b](https://github.com/afreenorbit/probate-frontend/commit/957ef2b043dbf8c8e3b0b243122899c5fb1c0464) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/executors/contactdetails/index.js:22` | [957ef2b](https://github.com/afreenorbit/probate-frontend/commit/957ef2b043dbf8c8e3b0b243122899c5fb1c0464) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/executors/currentname/index.js:16` | [393f2c8](https://github.com/afreenorbit/probate-frontend/commit/393f2c8fe31e72dde39e5db819a61d478937b744) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/executors/currentname/index.js:17` | [393f2c8](https://github.com/afreenorbit/probate-frontend/commit/393f2c8fe31e72dde39e5db819a61d478937b744) |
| `javascript:S7773` | Prefer `Number.isNaN` over `isNaN`. | `app/steps/ui/executors/currentnamereason/index.js:22` | [69befda](https://github.com/afreenorbit/probate-frontend/commit/69befda6cf06362834ce2de85a807829c1daf47f) |
| `javascript:S7773` | Prefer `Number.parseInt` over `parseInt`. | `app/steps/ui/executors/currentnamereason/index.js:23` | [69befda](https://github.com/afreenorbit/probate-frontend/commit/69befda6cf06362834ce2de85a807829c1daf47f) |

## What went wrong

- 14:20: the process stopped. 14:20: picked up again after step 3 of 9 (workspace) of `ft_will_condition`, with nothing finished done twice.
- The SonarQube gate on main read failed in 18 checks (first at 17:39); no new flag was started while it did.
- `ft_will_condition`: a Tirion session cut off by a restart was started again (round 1).
- `ft_will_condition`: build round 1 failed: scope check: behaviour guard: main's own tests fail on this change. Keep the ft_will_condition behaviour that stays exactly as it is, and do not edit tests to fit a new behaviour. Tirion got one retry with the failures.
- `ft_excepted_estates`: build round 1 failed: Tirion ended failed (tirion: failed after 3m 58s, 23 tool calls, 1 running, 24 files, claude-sonnet-5-5, 856,412 input and 9,947 output tokens, $0.57, session sess_57548852d45741b3); scope check: behaviour guard: main's own tests fail on this change. Keep the ft_excepted_estates behaviour that stays exactly as it is, and do not edit tests to fit a new behaviour; the repository tests (node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 15000 --exit) failed. Tirion got one r…
- `ft_excepted_estates`: build round 2 failed: Tirion ended failed (tirion: cancelled after 5m 36s, 8 tool calls, 2 running, 3 files, claude-sonnet-5-5, 448,966 input and 4,229 output tokens, $0.32, session sess_76bd7fdf9df5ecf7); scope check: behaviour guard: main's own tests fail on this change. Keep the ft_excepted_estates behaviour that stays exactly as it is, and do not edit tests to fit a new behaviour; the repository tests (node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 15000 --exit) failed.
- `sonar-index-1223-0849`: Tirion exited failed, but its change passed every check and was used.
- `sonar-index-1223-0849-8`: Tirion exited failed, but its change passed every check and was used.
- `sonar-index-1223-0849-9`: Tirion exited failed, but its change passed every check and was used.
- `sonar-localhost-1223-0849`: build round 1 failed: Tirion ended failed (tirion: cancelled after 26s, 7 tool calls, 2 files, claude-sonnet-5-5, 89,996 input and 1,095 output tokens, $0.06, session sess_83078d034a65b36c); scope check: no files changed. Tirion got one retry with the failures.
- `sonar-localhost-1223-0849`: build round 2 failed: Tirion ended failed (tirion: cancelled after 27s, 6 tool calls, 2 files, claude-sonnet-5-5, 92,364 input and 1,402 output tokens, $0.07, session sess_06e5e563111f05d0); scope check: no files changed.
- `sonar-localhost-1223-0849`: Tirion's permission rules denied the edit: Editing this protected content needs approval for this exact edit and its destinations.

## Needs a human

- Fix the failing SonarQube gate on main (new_duplicated_lines_density): no new flag starts while it fails.
- `ft_will_condition` (blocked): it needs a human review: 17 files changed (more than 12); 289 lines changed (more than 150). Branch: `night-shift/ft_will_condition`. Pull request: [#28](https://github.com/afreenorbit/probate-frontend/pull/28).
- `ft_excepted_estates` (failed): Tirion could not produce a clean change: behaviour guard: main's own tests fail on this change. Keep the ft_excepted_estates behaviour that stays exactly as it is, and do not edit tests to fit a new behaviour; the repository tests (node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot -…. Branch: `night-shift/ft_excepted_estates`.
- `sonar-localhost-1223-0849` (failed): Tirion's permission rules denied the edit: Editing this protected content needs approval for this exact edit and its destinations. Branch: `night-shift/sonar-localhost-1223-0849`.

## Reviewer notes

- `ft_will_condition`: The `ft_will_condition` flag was retired and is currently marked as on. The build and SonarQube analysis passed successfully, but the pull request is being held for human review due to the high volume of changed files and lines.
- `ft_excepted_estates`: The `ft_excepted_estates` flag has been retired. The build failed after two Tirion rounds because the main test suite encountered regressions and the repository's unit tests did not pass.
- `sonar-localhost-1223-0849`: The janitor job `sonar-localhost-1223-0849` failed because no files were changed, and consequently, the SonarQube analysis was skipped. The change did not pass local checks, so it was not published or merged to main.

_We left the stubborn ones on your desk, with notes. — the night crew_
