# Night Shift: feature-flag cleanup overnight

Product owners approve feature-flag retirements during the day, and every approval leaves dead code behind: the `if (isEnabled(...))` checks, the branch nobody takes any more, the tests for it. Nobody wants to spend a sprint on that. Night Shift does it overnight. While the team sleeps, it removes retired flags from the `sample-app/` storefront, has Tirion write each change, opens a pull request for it, and lets SonarQube decide whether that pull request is merged into `main`. At 07:00 the team reads a short report: what merged, what got stuck and why.

## Last night's shift: `night-20261221`

The crew was started at 02:17 IST on 21 Dec 2026 with `npm run shift -- --shift night-20261221 --hours 6` and left alone. Full log: [`runs/night-20261221/shift-log.md`](runs/night-20261221/shift-log.md); the report the team read in the morning: [`runs/night-20261221/morning-report.md`](runs/night-20261221/morning-report.md).

**5 flags merged · 0 blocked · 0 failed · 37 checks · 0 restarts · SonarQube gate on `main`: passed**

| Flag | Pull request | Opened → merged (IST) | GitHub Actions | SonarQube PR gate | Commit on `main` |
|---|---|---|---|---|---|
| `rounding_v2` | [#2](https://github.com/afreenorbit/night-shift/pull/2) | 03:18 | passed | passed, 0 issues | `03f840d` |
| `holiday_discount_2025` | [#3](https://github.com/afreenorbit/night-shift/pull/3) | 03:57 | passed | passed, 0 issues | `4804cfc` |
| `fuzzy_search` | [#4](https://github.com/afreenorbit/night-shift/pull/4) | 04:58 | passed | passed, 0 issues | `9b00ccd` |
| `free_shipping_threshold` | [#5](https://github.com/afreenorbit/night-shift/pull/5) | 05:57 | passed | passed, 0 issues | `4314da0` |
| `new_email_templates` | [#6](https://github.com/afreenorbit/night-shift/pull/6) | 06:58 | passed | passed, 0 issues | `171d597` |

The supervisor did not touch four flags: `old_checkout_flow` was already gone (merged in test shift 4 as PR #1), `ml_recommendations` has inconsistent environment states, `checkout_v2` is not approved, and `guildgate_kill_switch` is a control flag. `gift_wrap_option` and `legacy_tax_table` were posted to Discord for approval and stayed parked, because nobody reacted ✅ overnight. That is what should happen.

What did not go to plan, as it happened:

- Every Tirion session exited with code 1 ("incomplete", with 2 to 4 failed tool calls each, run under `--prompt-permission-mode fail-on-ask`), but only after it had written the change. The logs don't record which tool calls failed. The crew does not trust Tirion's own verdict. It checked each diff itself (only `sample-app/` touched, flag name gone, `npm test` green), and GitHub Actions and the SonarQube pull request gate then passed it. The morning report lists these under "What went wrong" instead of hiding them.
- The laptop lid was closed at 08:08, so Windows went into Modern Standby 9 minutes before the scheduled 08:17 end. When it woke at 10:00, the supervisor carried on in the same process, ran its final check and closed the shift. No restart was needed and nothing was lost. Checks ran every 10 minutes from 02:17 to 08:08, and `shift.json` has each one's timestamp.
- The first six-hour unattended run (Codex helping with setup, 20 Dec) is kept as well: [`runs/unattended-20261220/`](runs/unattended-20261220/).

| | |
|---|---|
| ![Six crew pull requests, all merged](docs/screenshots/07-github-overnight-prs.png) | ![SonarQube: every pull request gate passed](docs/screenshots/11-sonar-pull-requests.png) |
| The crew's pull requests, each squash-merged by the crew through GitHub's API | SonarQube Cloud analysed every pull request; all gates passed |
| ![PR #6 with the Scout brief, Tirion summary and SonarQube comment](docs/screenshots/08-github-pr6-sonar-comment.png) | ![main gate after the shift](docs/screenshots/09-sonar-main-after-overnight.png) |
| PR #6: the Scout brief, what Tirion changed (including its "incomplete" status), the SonarQube bot's gate, and the merge | `main` after the shift: gate passed, 0 open issues, 92.5% coverage |

## SonarQube says no, the plug gets pulled: `plug-20261221`

Every pull request overnight passed on the first try, so the morning after (10:32 to 11:32 IST) a one-hour shift tested the two things a team would worry about. Log: [`runs/plug-20261221/shift-log.md`](runs/plug-20261221/shift-log.md); report: [`runs/plug-20261221/morning-report.md`](runs/plug-20261221/morning-report.md). **2 merged · 0 blocked · 0 failed · 1 restart.**

**1. Pull the plug, for real.** At 10:37:07, while the crew was waiting for SonarQube on PR #7 (`gift_wrap_option`), the whole process tree was killed with `taskkill /T /F`. There was no Ctrl+C and no chance to clean up. 45 seconds later the same command ran again. The new process took over the dead process's lock and logged `resuming (restart 1): gift_wrap_option after step build`. It did not run Tirion again: it reused the same commit (93b9996) and the same pull request, went back to waiting for SonarQube, and merged at 10:42.

**2. SonarQube rejects a change, and Tirion fixes it.** Removing a flag can expose a bug that the flag was hiding. [`docs/seeded-sonar-issues.md`](docs/seeded-sonar-issues.md) shows how this one was planted, and also the first attempt that did not work. `vatBandsFooter` sorted with `bands.sort(legacy ? byRateAscending : undefined)`. SonarQube cannot see a bug in that form, and the tests didn't catch it, but with the flag off the footer read `0% / 20% / 5%`. Here is what happened when the crew retired `legacy_tax_table`:

| Time | What happened |
|---|---|
| 11:07 | Tirion's change leaves a plain `bands.sort()`. The crew's local checks pass (scope, flag gone, `npm test`). It opens [PR #9](https://github.com/afreenorbit/night-shift/pull/9). |
| 11:13 | **SonarQube fails the PR gate**: S2871, a CRITICAL reliability bug, "Provide a compare function to avoid sorting elements alphabetically". The crew does not merge. It logs `SonarQube fix round 1 of 2: sending 1 issue to Tirion`. |
| 11:17 | Tirion writes `bands.sort((a, b) => a - b)` and, without being asked, tightens the test to `assert.equal(vatBandsFooter(isEnabled), "0% / 5% / 20%")`. Pushed to the same pull request. |
| 11:24 | GitHub Actions pass, the gate passes with 0 issues, and the crew merges (6545bcc). The footer now reads `0% / 5% / 20%`. |

| | |
|---|---|
| ![Pull-the-plug run: kill and resume](docs/screenshots/12-terminal-pull-the-plug.png) | ![Timeline with the restart marker](docs/screenshots/14-timeline-plug-shift.png) |
| The kill and the resume, rendered from the real console output and shift log | `npm run timeline`: the dashed line is the restart; `legacy_tax_table` shows Tirion → SonarQube (failed) → Tirion → passed |
| ![PR 9: red cross on the first commit, green on the fix](docs/screenshots/13-github-pr9-sonar-rejected-then-fixed.png) | ![Tirion's fix commit](docs/screenshots/16-github-pr9-fix-commit.png) |
| PR #9: the first commit failed (✗), the crew's "Fix SonarQube findings" commit passed (✓), then the merge | Tirion's fix: a numeric comparator, and a test that checks the order |
| ![SonarQube issue on PR 9, fixed](docs/screenshots/17-sonar-pr9-issue-fixed.png) | ![Overnight timeline](docs/screenshots/15-timeline-overnight-shift.png) |
| SonarQube Cloud: the S2871 bug on PR #9, now Fixed | The overnight shift's timeline, 02:17 onwards |

### It doesn't only report good news

`main` did not start out clean. Its first analysis failed the gate with 11 issues (some planted on purpose, see [docs/seeded-sonar-issues.md](docs/seeded-sonar-issues.md)). Tirion fixed them through the same loop before the shift, and the gate turned green.

| | |
|---|---|
| ![main gate failed](docs/screenshots/01-sonar-main-gate-failed.png) | ![11 open issues](docs/screenshots/02-sonar-main-issues.png) |
| Before: the `main` gate failed | The 11 issues SonarQube found |
| ![main gate passed](docs/screenshots/03-sonar-main-gate-passed.png) | ![PR 1 checks](docs/screenshots/05-github-pr1-checks.png) |
| After Tirion's fix: passed | PR #1 (test shift 4): tests and the SonarQube scan as required checks |

## The morning report, five ways

Every format is generated by the crew at the end of the shift from the same run record (`runs/<shift>/shift.json`),
so they cannot disagree, and every one says what went wrong. Last night's, regenerated with `npm run report-pack -- --shift night-20261221`:

| Format | Last night's | |
|---|---|---|
| Discord message (handover card, then details) | [morning-report.md](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/morning-report.md) | ![handover card in Discord](docs/screenshots/26-discord-handover-card.png) posted by the crew to #night-shift; this one is from the Discord approval run, and it says plainly that main's gate was failing at the time |
| Email digest, every change linked | [rendered](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/digest.html) · [.eml](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/digest.eml) · [text](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/digest.txt) | written, not sent: sending needs a mail account |
| One-page dashboard | [rendered](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/dashboard.html) | ![dashboard](docs/screenshots/20-report-dashboard.png) |
| Voice note read out by the crew | [voice-note.mp3](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/voice-note.mp3) · [script](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/voice-note.txt) | edge-tts, with Windows' offline voice as fallback |
| Comic strip | [comic.png](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/comic.png) | ![comic](docs/screenshots/22-report-comic.png) |

At the end of a shift the crew posts the comic, the voice note, the dashboard and the digest to Discord as one message
after the report cards. Built by Tirion from [docs/prompts/16-morning-report-pack.md](docs/prompts/16-morning-report-pack.md).
How the project scores against each judging criterion: [docs/scorecard.md](docs/scorecard.md).

## The crew

Each approved flag runs through one checkpointed [Omega](https://www.npmjs.com/package/@future-agi/omega-core) workflow (`src/flag-workflow.mjs`), one flag at a time, under the shift supervisor (`src/shift.mjs`).

| Role | Omega piece | What it does |
|---|---|---|
| Supervisor | maintenance workflow (tool step) + shift loop | Every interval, reads `sample-app/flags/approvals.json` from `origin/main` and the SonarQube gate on `main`, queues newly approved flags, skips flags with overrides, unapproved flags and `guildgate_` control flags, and keeps `shift.json` and the logs. |
| Scout | tool step `scan` + agent step `scout` | `git grep`s the flag in `sample-app/src` and `sample-app/test` and writes the brief for Tirion: which branch to keep. |
| Tirion (Builder) | tool step `build`, worker via `SubagentSupervisor` + `CommandSubagentRunner` + `FileSubagentSessionStore` | Runs `tirion --prompt <brief> --mode build --access workspace` in a disposable git worktree on `night-shift/<flag>`. A session cut off by a restart is started again. |
| Checks | inside `build` | The diff may only touch `sample-app/`, the flag name must be gone, and `npm test` must pass. On a failure Tirion gets one retry with the output. |
| SonarQube + Gatekeeper | tool step `publish` + agent step `gatekeeper` | Commits, pushes the branch, opens (or reuses) its pull request, waits for GitHub Actions and up to 25 minutes for the SonarQube Cloud analysis of the pushed commit, then reads the pull request's gate and issues. A failing run or gate goes back to Tirion, up to two fix rounds pushed to the same branch. |
| Merger | tool step `merge` | Only when GitHub Actions passed and the pull request gate passed (re-read at merge time): squash-merges the pull request through GitHub's API with the head sha, then fast-forwards the local `main`. A held pull request stays open and gets the reason as a comment. The crew never pushes to `main`. |
| Reviewer | agent step `reviewer` | Writes the flag's notes for the morning report from the recorded results only. |

## Nothing reaches main without SonarQube

SonarQube Cloud's free plan analyses only `main` and pull requests, never other branches, so the crew works through pull requests.

1. Tirion's change is committed on `night-shift/<flag>`, pushed, and opened as a pull request into `main` ("Retire feature flag <flag>"), or added to the one already open for that branch.
2. `.github/workflows/quality.yml` runs the tests and the SonarQube pull request scan (`-Dsonar.qualitygate.wait=true`). The crew waits for that `pull_request` run of the pushed commit, not for the branch's push run.
3. The crew waits until SonarQube has analysed that commit (`api/project_pull_requests/list`; if the API does not name the commit, until the GitHub Actions scan of it has finished), then reads the gate (`api/qualitygates/project_status?pullRequest=`) and the issues (`api/issues/search?pullRequest=&resolved=false`).
4. A failed run, a failing gate or open issues go back to Tirion; it fixes them, the local checks run again and the branch is pushed again (up to two rounds, then the flag is blocked for a human).
5. Only when GitHub Actions passed and the gate passed with no open issues, both still true when re-read, is the pull request squash-merged, passing the head sha so GitHub refuses if the branch moved.
6. Otherwise the pull request stays open with a comment saying why.

A failing gate on `main` itself stops new flags from starting until it passes.

### Guards

- **Keep existing behaviour.** Before publishing a flag change, the crew runs the app tests from the merge base against the changed source. It skips only tests for the retired branch labelled `legacy behaviour (flag <name>)`. Editing the candidate's tests cannot hide a failure in these baseline tests.
- **Hold risky changes for review.** The defaults in [`night-shift.config.json`](night-shift.config.json) hold changes over six files or 150 added and deleted lines, changes to designated paths, and deleted files. The pull request stays open with the reason.
- **Recheck when main moves.** If the candidate is behind `main`, the crew allows one refresh, reruns the local checks and behaviour guard, then requires GitHub Actions and SonarQube results for the refreshed head. Missing or stale results hold the merge.

The [retrospective guard](docs/merge-guards.md) caught a regression in [PR #4](https://github.com/afreenorbit/night-shift/pull/4), which merged before the guard existed. The `fuzzy_search` cleanup dropped validation of the flag-reader argument. To reproduce the missing `TypeError` in PowerShell, run the previous revision's test against the merged source in a temporary clone.

```powershell
$repro = Join-Path ([System.IO.Path]::GetTempPath()) ("night-shift-pr4-" + [guid]::NewGuid())
git clone --quiet --no-local . $repro
git -C $repro switch --quiet --detach 9b00ccd
git show '9b00ccd^:sample-app/test/search.test.mjs' |
  Set-Content -Encoding utf8 -LiteralPath (Join-Path $repro 'sample-app/test/search.test.mjs')
node --test --test-name-pattern="rejects malformed input" (Join-Path $repro 'sample-app/test/search.test.mjs')
```

### SonarQube janitor

When a check finds no flag due, queued or running, the supervisor reads the open SonarQube issues on `main` under `sample-app/src` and queues one janitor job per file (`sonar-<file stem>` on `night-shift/sonar-<file stem>`, `src/janitor-plan.mjs`). Each job runs the same gated crew (`src/janitor-workflow.mjs`): Tirion fixes exactly those issues without changing behaviour, the change may only touch that file and `sample-app/test`, and it merges only when GitHub Actions and the pull request gate passed, the pull request has no open issue and the targeted issues are not among them. A pull request analysis reports issues on new code only, so an issue on an untouched line is confirmed gone only by the next analysis of `main`. A file is not redone once merged or blocked, and is left alone after two failed attempts. The issues on `main` were planted on purpose; see [docs/seeded-sonar-issues.md](docs/seeded-sonar-issues.md).

## Running it

Needs Node.js 22.18 or later and [Tirion](https://www.tirioncode.com/reference/getting-started/install/). Copy `.env.example` to `.env` and set:

- `ANTHROPIC_API_KEY`: for the Omega agent steps (and Tirion).
- `OMEGA_MODEL`: the Omega model (default `anthropic:claude-haiku-5-5`).
- `OMEGA_FALLBACK_MODELS` (optional): comma-separated models tried in order when a call to `OMEGA_MODEL` fails, for example `groq:openai/gpt-oss-120b,google:gemini-3.5-flash-lite`. Free-tier quotas can run out in the night; with fallbacks the agents keep working.
- `TIRION_BIN`, `TIRION_MODEL`: the Tirion executable (default `tirion`) and model (default `claude-opus-5-5`).
- `SONAR_PROJECT_KEY`: the SonarQube Cloud project that gates `main` (required).
- `GITHUB_TOKEN=` (required): a fine-grained GitHub token for **this repository only**, with **Contents** and **Pull requests** read and write. The crew needs it to open, comment on and merge pull requests (for a private repository it also needs Actions read). The shift refuses to start without it. It is never printed or logged, and Tirion and the local tests do not get it. Pushing the branches uses your normal git credentials.
- `GITHUB_REPOSITORY` (optional): `owner/repo`, default `afreenorbit/night-shift`.
- `DISCORD_WEBHOOK_URL` (optional): a `https://discord.com/api/webhooks/...` URL. The supervisor then posts short live updates to Discord (shift started, resumed after a restart, flag merged with its commit link, flag blocked or failed with the reason, `main` gate failing) and, at the end, the morning report as two cards: a short handover (what happened and what needs you, with a link to the report) and the details, with tables turned into bullet lists. Leave it empty to run without Discord. A failed post is logged and never stops the shift, and the URL is never logged. With a webhook, updates are colour-coded cards (green merged, amber blocked or held, red failed or restart, blue shift news; the morning report is green when nothing needs you and amber otherwise) with commit and SonarQube branch links.
- `DISCORD_BOT_TOKEN`, `DISCORD_CHANNEL_ID`, `DISCORD_APPROVER_IDS` (optional, all three or none; approver ids comma separated): the supervisor posts "Retire `<flag>`?" cards for flags that agree across environments with no overrides but are not approved yet (at most 2 per check, once per flag per shift). A ✅ from a listed approver makes the flag due at once; it then goes through the normal workflow and SonarQube gate, and the bot replies when it merges or is blocked. State lives in `runs/<shift>/discord-approvals.json`; the token is never logged.

Keys come from the environment only and never appear in the logs.

```powershell
npm ci --ignore-scripts
npm test                                   # crew tests and the sample-app tests
npm run shift -- --shift night-01 --hours 6 [--interval-minutes 10]
```

CI needs the `SONAR_TOKEN` secret and the `SONAR_PROJECT_KEY` and `SONAR_ORGANIZATION` variables. The scan runs on pushes to `main`, on manual runs of `main`, and on pull requests from this repository's `night-shift/**` branches (the free plan analyses only `main` and pull requests).

## Pull the plug

1. Start a shift: `npm run shift -- --shift night-01 --hours 6`.
2. Kill it in the middle of a flag (Ctrl+C or close the window). Ctrl+C logs "stop requested ... run the same command to resume". The checkpoints stay on disk.
3. Run the same command again. The log says `process stopped earlier; resuming (restart 1): <flag> after step <step>`. The flag continues from its Omega checkpoint, finished steps are not repeated, and merged or blocked flags are never redone. The shift keeps its original start time.

Only one supervisor runs per shift (`runs/<shift>/shift.lock`). A restart takes over a lock left by a dead process. See [`plug-20261221`](#sonarqube-says-no-the-plug-gets-pulled-plug-20261221) for the live hard kill on December 21. `npm run plug-test` repeats the test offline in a throwaway repository. `npm run plug-test -- --every-step` tests all nine crew-step boundaries. It kills the worker after a checkpoint is saved and before the next node executes, then checks that completed steps stay completed and exactly one pull request is merged.

## Where to look

- `runs/<shift>/shift-log.md`: one `HH:MM role message` line per event (`shift-log.jsonl` has the same events for machines).
- `runs/<shift>/morning-report.md`: the headline, a table per flag (outcome, pull request, commit on `main`, pull request gate, Tirion rounds), "What went wrong", "Needs a human", hours on shift and checks run. It is rewritten after every flag.
- `runs/<shift>/shift.json` and `runs/<shift>/flags/<flag>/events.jsonl`: state and per-flag step events. Worktrees, checkpoints and session stores are git-ignored.
- SonarQube: <https://sonarcloud.io/summary/overall?id=afreenorbit_night-shift&branch=main>

## How it was built

Tirion wrote the code from the prompts in [`docs/prompts/`](docs/prompts/). Every session, including the ones that stopped early, is listed in [`docs/tirion-sessions.md`](docs/tirion-sessions.md). Claude Code wrote the design brief ([`docs/design.md`](docs/design.md)) and the prompts and reviewed the results. Earlier, Codex helped set up the repository.
