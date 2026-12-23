# Morning report: shift plug-bigapp-20261223

Good morning. Here is what happened while you were away:

- 1 flag retired, 1 pull request merged
- 1 change failed
- 3 restarts, the last one: 08:29: the process stopped. 08:30: picked up again after step 4 of 9
- SonarQube quality gate on main: Passed
- Needs you: look at failed `sonar-localhost`

**1 merged · 0 blocked · 0 failed · 0 skipped** · SonarQube gate on main: **passed** · SonarQube janitor: **0 merged · 0 blocked · 1 failed**

On shift 0.2 h (08:18 to 08:33, still running), 2 checks run, 3 restarts. Run log: `runs/plug-bigapp-20261223/shift-log.md`.

Not finished: `sonar-AdditionalExecutorInvite` (queued), `sonar-DateValidation` (queued), `sonar-DetectDataChange` (queued), `sonar-DocumentUpload` (queued), `sonar-index` (queued), `sonar-index-10` (queued), `sonar-index-11` (queued), `sonar-index-12` (queued), `sonar-index-13` (queued), `sonar-index-14` (queued), `sonar-index-15` (queued), `sonar-index-16` (queued), `sonar-index-17` (queued), `sonar-index-18` (queued), `sonar-index-19` (queued), `sonar-index-2` (queued), `sonar-index-3` (queued), `sonar-index-4` (queued), `sonar-index-5` (queued), `sonar-index-6` (queued), `sonar-index-7` (queued), `sonar-index-8` (queued), `sonar-index-9` (queued).

## Flags

| Flag | Kept | Outcome | Pull request | Commit on main | SonarQube PR gate | Tirion rounds | SonarQube fix rounds |
|---|---|---|---|---|---|---|---|
| `ft_pcq` | on | merged | [#26](https://github.com/afreenorbit/probate-frontend/pull/26) | [fc0054d](https://github.com/afreenorbit/probate-frontend/commit/fc0054d22913c32ffb24f0e4032163cff479947c) | passed | 1 | 0 |

## SonarQube janitor

| Job | File | Outcome | Pull request | Commit on main | SonarQube PR gate | Issues fixed | Tirion rounds |
|---|---|---|---|---|---|---|---|
| `sonar-AdditionalExecutorInvite` | `app/utils/AdditionalExecutorInvite.js` | queued | — | — | — | — of 1 | — |
| `sonar-DateValidation` | `app/utils/DateValidation.js` | queued | — | — | — | — of 3 | — |
| `sonar-DetectDataChange` | `app/wrappers/DetectDataChange.js` | queued | — | — | — | — of 1 | — |
| `sonar-DocumentUpload` | `app/utils/DocumentUpload.js` | queued | — | — | — | — of 2 | — |
| `sonar-index` | `app/steps/ui/executors/alias/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-10` | `app/steps/ui/iht/ihtestatevalues/index.js` | queued | — | — | — | — of 3 | — |
| `sonar-index-11` | `app/steps/ui/iht/paper/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-12` | `app/steps/ui/iht/probateestatevalues/index.js` | queued | — | — | — | — of 3 | — |
| `sonar-index-13` | `app/steps/ui/iht/value/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-14` | `app/steps/ui/iht/valueassetsoutside/index.js` | queued | — | — | — | — of 1 | — |
| `sonar-index-15` | `app/steps/ui/payment/breakdown/index.js` | queued | — | — | — | — of 1 | — |
| `sonar-index-16` | `app/steps/ui/pin/signin/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-17` | `app/steps/ui/stoppage/index.js` | queued | — | — | — | — of 1 | — |
| `sonar-index-18` | `app/steps/ui/verify/verifydod/index.js` | queued | — | — | — | — of 3 | — |
| `sonar-index-19` | `app/steps/ui/will/codicilsnumber/index.js` | queued | — | — | — | — of 1 | — |
| `sonar-index-2` | `app/steps/ui/executors/coapplicantadopteddeceasedin/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-3` | `app/steps/ui/executors/coapplicantadopteddeceasedout/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-4` | `app/steps/ui/executors/coapplicantadoptiondeceasedplace/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-5` | `app/steps/ui/executors/coapplicantemail/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-6` | `app/steps/ui/executors/coapplicantname/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-7` | `app/steps/ui/executors/contactdetails/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-8` | `app/steps/ui/executors/currentname/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-index-9` | `app/steps/ui/executors/currentnamereason/index.js` | queued | — | — | — | — of 2 | — |
| `sonar-localhost` | `app/resources/localhost-ssl/localhost.key` | failed | — | — | — | — of 1 | — |

## SonarQube issues fixed

No SonarQube issue was fixed on main during this shift.

## What went wrong

- 08:18: the process stopped. 08:18: picked up again after step 2 of 9 (scout) of `ft_pcq`, with nothing finished done twice.
- 08:18: the process stopped. 08:19: picked up again after step 3 of 9 (workspace) of `ft_pcq`, with nothing finished done twice.
- 08:29: the process stopped. 08:30: picked up again after step 4 of 9 (build) of `ft_pcq`, with nothing finished done twice.
- `ft_pcq`: a Tirion session cut off by a restart was started again (round 1).
- `sonar-localhost`: the workflow stopped at step workspace: Command failed: git worktree add -B night-shift/sonar-localhost C:\Users\ADMIN\OneDrive\Desktop\Afreen\probate-frontend\runs\plug-bigapp-20261223\jobs\sonar-localhost\work origin/main fatal: 'night-shift/sonar-localhost' is already used by worktree at 'C:/Users/ADMIN/OneDrive/Desktop/Afreen/probate….

## Needs a human

- `sonar-localhost` (failed): the workflow stopped at step workspace: Command failed: git worktree add -B night-shift/sonar-localhost C:\Users\ADMIN\OneDrive\Desktop\Afreen\probate-frontend\runs\plug-bigapp-20261223\jobs\sonar-localhost\work origin/main fatal: 'night-shift/sonar-localhost' is already used by worktree at 'C:/Users/ADMIN/OneDrive/Desktop/Afreen/probate…. Branch: `night-shift/sonar-localhost`.

## Reviewer notes

- `ft_pcq`: The `ft_pcq` flag has been retired. The build process was successful, and the associated pull request was merged without any failures.

_We left the stubborn ones on your desk, with notes. — the night crew_
