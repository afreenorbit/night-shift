# Graveyard Crew: feature-flag cleanup overnight

[Six-hour log](runs/evening-20261221/shift-log.md) · [SonarQube gate](https://sonarcloud.io/summary/new_code?id=afreenorbit_night-shift) · [Live restart](runs/plug-20261221/shift-log.md) · [**On a real codebase**](#on-a-real-codebase-a-fork-of-an-hmcts-app) · [Three more live kills](#killed-three-more-times-live-livekill-20261222) · [Run the checks](docs/repair-verification.md) · [Scorecard](docs/scorecard.md)

**Demo guide · 2:34** — In the accompanying video, see Tirion at 0:52, Omega at 1:18, the failed gate and repair at 1:32, and the restart at 1:52.

**What stops a bad repair?** In [PR #14](https://github.com/afreenorbit/night-shift/pull/14), a passing fix rewrote a test to expect the wrong order. After the shift we added a check before push. If a flag repair changes tests, the crew holds the PR for a person. Replaying the original patch left the remote unchanged. A numeric fix that preserved the tests went through.

[Verification results](docs/repair-verification.md) · **216 tests passed** · **9/9 restart boundaries** · [Two independent npm/node-semver patch replays](docs/repair-verification.md#independent-patches-from-npmnode-semver)

Product owners approve feature-flag retirements during the day, and every approval leaves dead code behind: the `if (isEnabled(...))` checks, the branch nobody takes any more, the tests for it. Nobody wants to spend a sprint on that. Graveyard Crew, built for the WeMakeDevs Night Shift hackathon, does it overnight. While the team sleeps, it removes retired flags from the `sample-app/` storefront, has Tirion write each change, opens a pull request for it, and lets SonarQube decide whether that pull request is merged into `main`. At the end of the shift the team gets a short, honest report: what merged, what got stuck and why.

How it scores against each judging criterion, with evidence: [docs/scorecard.md](docs/scorecard.md)

## The judged run: `evening-20261221`, 6 hours unattended

Started at 17:27 IST on 21 Dec 2026 with `npm run shift -- --shift evening-20261221 --hours 6 --interval-minutes 10` and left alone until it ended itself at 23:27. Log: [`runs/evening-20261221/shift-log.md`](runs/evening-20261221/shift-log.md) · report: [`morning-report.md`](runs/evening-20261221/morning-report.md) · [dashboard](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/dashboard.html).

**5 flags merged · 0 held · 0 failed · 12 skipped with reasons · 37 checks · 0 restarts · 6.0 active hours · `main` gate passed at every check**

| Flag | Pull request | Merged (IST) | SonarQube PR gate | Tirion rounds | Evidence |
|---|---|---|---|---|---|
| `order_notes_long` | [#11](https://github.com/afreenorbit/night-shift/pull/11) | 18:34 | passed, 0 issues | 1 | [PR](docs/screenshots/27-github-pr11-merged-by-crew.png) · [Actions](docs/screenshots/28-github-actions-pr11.png) · [diff](docs/screenshots/29-github-pr11-diff.png) · [Discord](docs/screenshots/30-discord-pr11-merged.png) |
| `legacy_coupon_format` | [#12](https://github.com/afreenorbit/night-shift/pull/12) | 19:38 | passed, 0 issues | 1 | [PR](docs/screenshots/31-github-pr12-merged-by-crew.png) · [Actions](docs/screenshots/32-github-actions-pr12.png) · [diff](docs/screenshots/33-github-pr12-diff.png) · [Discord](docs/screenshots/34-discord-pr12-merged.png) |
| `winter_banner_2025` | [#13](https://github.com/afreenorbit/night-shift/pull/13) | 20:37 | passed, 0 issues | 1 | [PR](docs/screenshots/35-github-pr13-merged-by-crew.png) · [Actions](docs/screenshots/36-github-actions-pr13.png) · [diff](docs/screenshots/37-github-pr13-diff.png) · [Discord](docs/screenshots/38-discord-pr13-merged.png) |
| `loyalty_tiers_v1` | [#14](https://github.com/afreenorbit/night-shift/pull/14) | 21:44 | **failed** (S2871), then passed | 1 + 1 fix round | see below |
| `saved_cart_30d` | [#15](https://github.com/afreenorbit/night-shift/pull/15) | 22:34 | passed, 0 issues | 1 | [PR](docs/screenshots/52-github-pr15-merged-by-crew.png) · [Actions](docs/screenshots/53-github-actions-pr15.png) · [diff](docs/screenshots/54-github-pr15-diff.png) · [Discord](docs/screenshots/55-discord-pr15-merged.png) |

Approvals arrived on a timer from `sample-app/flags/approvals.json` (one about every hour), and nobody gave the crew any input during the run. The laptop was in use meanwhile, for example to take the screenshots below as each pull request merged. Flags already retired on earlier nights were skipped as "already removed from the code"; two with inconsistent environment states, one unapproved and one control flag were skipped with those reasons.

### SonarQube said no, Tirion fixed it, and a review found the fix was wrong

The sort bug was planted before the shift to test the gate ([how](docs/seeded-sonar-issues.md)). The rejection, the flawed fix and the review that caught it were not staged.

| Time | What happened |
|---|---|
| 21:32 | Tirion retires `loyalty_tiers_v1`. The kept branch calls `thresholds.sort()` with no compare function. Local checks pass; the crew opens [PR #14](https://github.com/afreenorbit/night-shift/pull/14). |
| 21:35 | **SonarQube fails the PR gate**: S2871, Reliability High. `[0, 500, 2000, 10000]` sorts as text, to `[0, 10000, 2000, 500]`. The crew does not merge and sends the issue to Tirion: fix round 1 of 2. |
| 21:39 | Tirion adds `String(a).localeCompare(String(b))`. SonarQube's gate passes (0 issues) and the crew merges at 21:44. |
| 21:50 | **Reviewing the merged change, we found the fix kept the bug**: a text compare function satisfies the rule but keeps the text order, and the fix round had rewritten the comment and the test to match. |
| 23:38 | After the shift, so `main` did not move under the crew: [PR #16](https://github.com/afreenorbit/night-shift/pull/16): Tirion sorts by value and the test pins `[0, 500, 2000, 10000]`, through its own Actions run and SonarQube gate. Fix rounds now tell Tirion to fix the defect, not the warning, and never to change a test's expected values to match flagged code ([c6e4ae6](https://github.com/afreenorbit/night-shift/commit/c6e4ae6)). |

| | |
|---|---|
| ![PR 14: SonarQube's gate failed](docs/screenshots/40-github-pr14-sonar-rejected.png) | ![SonarQube points at the sort](docs/screenshots/43-sonar-pr14-issue-code.png) |
| Captured live at 21:35, before the fix replaced SonarQube's comment | SonarQube Cloud: the issue, on line 10 |
| ![Tirion's fix round commit](docs/screenshots/48-github-pr14-fix-commit.png) | ![PR 16: fixed properly](docs/screenshots/68-github-pr16-loyalty-fixed-properly.png) |
| The fix round: rule satisfied, bug kept, test rewritten to match | The follow-up: sorted by value, gate passed, merged |

More for PR #14: [SonarQube issues](docs/screenshots/41-sonar-pr14-issues-found.png) · [gate failed](docs/screenshots/42-sonar-pr14-gate-failed.png) · [first commit](docs/screenshots/44-github-pr14-first-attempt-commit.png) · [merged PR](docs/screenshots/45-github-pr14-merged-by-crew.png) · [Actions](docs/screenshots/46-github-actions-pr14.png) · [diff](docs/screenshots/47-github-pr14-diff.png) · [gate passed](docs/screenshots/49-sonar-pr14-gate-passed.png) · [issue Fixed](docs/screenshots/50-sonar-pr14-issue-fixed.png) · [Discord](docs/screenshots/51-discord-pr14-merged.png) · [PR #16 diff](docs/screenshots/69-github-pr16-diff.png)

### What the report admitted

- The SonarQube rejection and the fix round, above.
- Every Tirion session exited "incomplete" with one to three failed tool calls (under `fail-on-ask`), though each change passed every check; the crew trusts its own checks, not Tirion's verdict.
- After each merge the crew could not fast-forward the original local checkout, because it had uncommitted edits to `README.md` and `docs/design.md`. Git refused rather than overwrite them. The merges on GitHub were unaffected.
- "Needs you: approve 1 waiting flag" refers to `returns_window_60d`, which had already been retired in the afternoon Discord demo ([PR #10](https://github.com/afreenorbit/night-shift/pull/10)); with no code left, a ✅ would only be skipped.

| | |
|---|---|
| ![Handover card in Discord](docs/screenshots/60-discord-evening-handover-card.png) | ![The report pack in Discord](docs/screenshots/63-discord-evening-report-pack.png) |
| 23:27, #night-shift: the handover card | Then the comic and the voice note, with the dashboard and digest as files |

## On a real codebase: a fork of an HMCTS app

On 22 Dec we pointed the crew at code we did not write: [our fork](https://github.com/afreenorbit/probate-caveats-frontend) of [`hmcts/probate-caveats-frontend`](https://github.com/hmcts/probate-caveats-frontend), a UK courts service with about 4,200 lines of JavaScript, its own mocha tests and its own [SonarQube project](https://sonarcloud.io/summary/overall?id=afreenorbit_probate-caveats-frontend&branch=main). This is a demo on a fork. We are not affiliated with HMCTS, nothing was sent to them, and we approved the flag ourselves.

| Job | Pull request | Result |
|---|---|---|
| Fix a SonarQube issue that was already in the app (S8786, a slow regular expression) | [#2](https://github.com/afreenorbit/probate-caveats-frontend/pull/2) | merged; SonarQube marks the issue **Fixed**, the app went from 87 open issues to 86 |
| Retire `ft_probate_fee_increase_2026`, keeping the 2026 fee | [#1](https://github.com/afreenorbit/probate-caveats-frontend/pull/1) | blocked on the first shift, merged on the second; no trace of the flag is left in the code, config or tests |
| Fix 3 SonarQube issues in `DateStep.js` (S7773) | [#3](https://github.com/afreenorbit/probate-caveats-frontend/pull/3) | merged; all 3 gone |
| Fix 2 SonarQube issues in the payment breakdown step (S7773) | [#4](https://github.com/afreenorbit/probate-caveats-frontend/pull/4) | **held**, still open: the gate had passed, but SonarQube read "pending" when the crew checked again just before merging, so it did not merge |
| Remove a private key from the repository (S6706, for `localhost`) | none | **failed**: after two attempts of two sessions each, the crew found no changed file, so it published nothing. One session reported editing two files, and the records do not say what happened to that edit. This one needs a person |

**Nobody planted that regular expression.** With the flag blocked, the crew's SonarQube janitor picked it up by itself. We compared the old and new versions separately: the same result on 500,000 random strings, and on 60,000 spaces the time fell from about 3 seconds to about 1 millisecond.

| | |
|---|---|
| ![The regular expression fix](docs/screenshots/88-real-app-pr2-diff.png) | ![SonarQube marks it fixed](docs/screenshots/90-real-app-sonar-issue-fixed.png) |
| PR #2: Tirion's one-line fix | SonarQube Cloud: status Fixed |
| ![The flag's diff](docs/screenshots/92-real-app-pr1-diff.png) | ![PR 1 merged](docs/screenshots/95-real-app-pr1-merged.png) |
| PR #1: the old fee path removed | PR #1: gate passed on the exact commit, then merged |
| ![Merged, failed and held in Discord](docs/screenshots/99-real-app-discord-merged-failed-held.png) | ![PR 3 merged](docs/screenshots/98-real-app-pr3-merged.png) |
| Discord: two merged, one failed, one held, each with its reason | PR #3: gate passed, 3 issues gone |

What it took, and what went wrong:

- **The first shift blocked the flag.** GitHub Actions could not install the app's packages: yarn's stricter check on public pull requests rejected an entry that was already in the app's lockfile. The crew used its two fix rounds and held the merge; Tirion did not touch the lockfile or the workflow to get a green check. We corrected the entry by hand on the fork and left the check on.
- **We forgot to install the app's packages** before the first start, so its tests could not run. We stopped the crew, installed them and resumed the same shift.
- **SonarQube could not see the fork's pull requests** until we gave its GitHub app access. The crew waited and did not merge without a verdict. We closed and reopened PR #2 to trigger its first analysis.
- **Every pull request here needed that nudge.** Even with access, SonarQube's automatic analysis did not start by itself on the commits we needed, so we closed and reopened each of the four by hand, once. On PR #4 that probably also started the second analysis that made the crew hold it. The crew's code, checks and merges were its own, but these two shifts were not unattended. On our own repository, analysis starts without help.
- **No coverage figure.** Automatic analysis does not import coverage, so the gate on the fork says nothing about it. The app's own unit tests ran on every change, in the crew's worktree and in GitHub Actions.
- **A green result for the wrong commit.** On the second shift, SonarQube passed PR #1 on the commit from the first shift and missed the new one. The crew ignored that result, because it accepts only the exact commit it pushed. We reopened PR #1 to get the right one analysed, and then the crew merged.

After these two shifts the app had 83 open issues: 79 are tests that SonarQube says have no assertion, which the crew did not touch.

Logs: first shift [log](runs/realapp-20261222/shift-log.md) and [report](runs/realapp-20261222/morning-report.md) · second shift [log](runs/realapp2-20261222/shift-log.md) and [report](runs/realapp2-20261222/morning-report.md). More: [PR #1 opened](docs/screenshots/91-real-app-pr1-opened.png) · [Actions failed](docs/screenshots/93-real-app-pr1-actions-failed.png) · [PR #2 merged](docs/screenshots/89-real-app-pr2-merged.png) · [main's gate](docs/screenshots/94-real-app-sonar-main.png) · [ratings](docs/screenshots/100-real-app-sonar-ratings.png) · [first report in Discord](docs/screenshots/96-real-app-discord-report.png) · [second report](docs/screenshots/101-real-app-discord-second-report.png) and [details](docs/screenshots/102-real-app-discord-second-report-details.png)

## Killed three more times, live: `livekill-20261222`

After the judged run, on 22 Dec, we ran a shorter shift to answer one question: does it survive a kill at *any* step? A script stopped the whole process tree with `taskkill /T /F` at a planned step, waited 20 seconds or less, and ran the same command again. Log: [`shift-log.md`](runs/livekill-20261222/shift-log.md) · kills: [`kills.log`](runs/livekill-20261222/kills.log) · report: [`morning-report.md`](runs/livekill-20261222/morning-report.md).

| Killed at (IST) | During | Came back | Result |
|---|---|---|---|
| 11:30:47 | `free_returns_label`: Tirion was editing | after `workspace`, with a fresh Tirion session | [PR #17](https://github.com/afreenorbit/night-shift/pull/17) merged |
| 13:49:59 | `parcel_bands_v1`: waiting for SonarQube | after `build`: same commit, same pull request | [PR #19](https://github.com/afreenorbit/night-shift/pull/19) rejected, fixed, merged |
| 14:04:14 | `search_min_two_chars`: just before the merge step | after `publish` | [PR #20](https://github.com/afreenorbit/night-shift/pull/20) merged once |

**The same trap, a better fix.** `parcel_bands_v1` hid a second planted sort bug ([disclosed here](docs/seeded-sonar-issues.md)). SonarQube failed the pull request, and this time Tirion fixed the bug itself in one line, `bands.sort((a, b) => a - b)`, and left the tests alone. The [repair guard](docs/repair-verification.md) had nothing to hold. It has blocked the bad PR #14 patch in a replay, but it has not yet had to block one in a live shift.

| | |
|---|---|
| ![PR 19 rejected](docs/screenshots/74-github-pr19-sonar-rejected.png) | ![PR 19 one-line fix](docs/screenshots/77-github-pr19-one-line-fix.png) |
| SonarQube fails PR #19, minutes after the kill | Tirion's fix: one line, no test touched |
| ![PR 19 merged](docs/screenshots/78-github-pr19-merged.png) | ![Restarts and merge in Discord](docs/screenshots/82-discord-livekill-restarts-then-merged.png) |
| Red, green, merged | The same story in Discord |

What did not go to plan:

- **`gift_message_120` failed and was not published.** The laptop was at 19% battery and too slow, and a test with a 45 s limit timed out twice. The crew opened no pull request.
- **One kill does not count.** The one at 11:51 landed after that flag had already failed, so it proved nothing.
- **We paused the shift by hand** from 11:53 to 13:46, until the laptop was plugged in.
- **An accidental kill found a real bug.** We stopped the process while it was sending its report. The restart said "nothing to do", and the comic, voice note and dashboard never reached Discord. (The copies in [`report/`](runs/livekill-20261222/report) were generated afterwards from the run record.) Tirion fixed it in [PR #21](https://github.com/afreenorbit/night-shift/pull/21) ([screenshot](docs/screenshots/87-github-pr21-merged.png)): a restart now sends the missing parts.

More: [PR #17](docs/screenshots/71-github-pr17-merged-after-kill.png) · [PR #19 opened](docs/screenshots/72-github-pr19-opened.png) · [still one commit after the kill](docs/screenshots/73-github-pr19-one-commit-after-kill.png) · [the SonarQube issue](docs/screenshots/75-sonar-pr19-issue.png) · [the rejected code](docs/screenshots/76-github-pr19-rejected-diff.png) · [PR #20](docs/screenshots/79-github-pr20-merged-after-kill.png) · Discord: [first restart](docs/screenshots/80-discord-livekill-started-and-restart-1.png), [the failed flag](docs/screenshots/81-discord-livekill-failed-flag.png), [restart before the merge](docs/screenshots/83-discord-livekill-restart-before-merge.png), [the report](docs/screenshots/84-discord-livekill-report.png)

## The overnight shift: `night-20261221`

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
so they cannot disagree, and every one says what went wrong. Tonight's, from `evening-20261221`, posted to Discord at 23:27:

| Format | `evening-20261221` | |
|---|---|---|
| Discord message (handover card, details, then the files) | [morning-report.md](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/morning-report.md) | ![handover card](docs/screenshots/60-discord-evening-handover-card.png) [details](docs/screenshots/61-discord-evening-details-flags.png) · [what went wrong](docs/screenshots/62-discord-evening-what-went-wrong.png) · [files](docs/screenshots/64-discord-evening-report-files.png) |
| Email digest, every change linked | [rendered](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/digest.html) · [.eml](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/digest.eml) · [text](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/digest.txt) | [screenshot](docs/screenshots/66-evening-email-digest.png); written, not sent: sending needs a mail account |
| One-page dashboard | [rendered](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/dashboard.html) | ![dashboard](docs/screenshots/65-evening-dashboard.png) |
| Voice note read out by the crew (17 s) | [voice-note.mp3](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/voice-note.mp3) · [script](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/voice-note.txt) | edge-tts, with Windows' offline voice as fallback |
| Comic strip | [comic.png](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/comic.png) | ![comic](docs/screenshots/67-evening-comic.png) |

The overnight run's pack, regenerated with `npm run report-pack -- --shift night-20261221`, was delivered at 10:00 in the morning:

| Format | `night-20261221` | |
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

## Nothing the crew writes reaches main without SonarQube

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
- `SONAR_PROJECT_KEY`: the SonarQube Cloud project that gates `main` (required; with `--target`, the target's project).
- `GITHUB_TOKEN=` (required): a fine-grained GitHub token for **this repository only**, with **Contents** and **Pull requests** read and write. The crew needs it to open, comment on and merge pull requests (for a private repository it also needs Actions read). The shift refuses to start without it. It is never printed or logged, and Tirion and the local tests do not get it. Pushing the branches uses your normal git credentials.
- `GITHUB_REPOSITORY` (optional): `owner/repo`, default `afreenorbit/night-shift`. Required with `--target`.
- `NIGHT_SHIFT_TARGETS` (optional): the one folder a `--target` checkout must sit directly inside; default: the folder that holds this checkout.
- `DISCORD_WEBHOOK_URL` (optional): a `https://discord.com/api/webhooks/...` URL. The supervisor then posts short live updates to Discord (shift started, resumed after a restart, flag merged with its commit link, flag blocked or failed with the reason, `main` gate failing) and, at the end, the morning report as two cards: a short handover (what happened and what needs you, with a link to the report) and the details, with tables turned into bullet lists. Leave it empty to run without Discord. A failed post is logged and never stops the shift, and the URL is never logged. With a webhook, updates are colour-coded cards (green merged, amber blocked or held, red failed or restart, blue shift news; the morning report is green when nothing needs you and amber otherwise) with commit and SonarQube branch links.
- `DISCORD_BOT_TOKEN`, `DISCORD_CHANNEL_ID`, `DISCORD_APPROVER_IDS` (optional, all three or none; approver ids comma separated): the supervisor posts "Retire `<flag>`?" cards for flags that agree across environments with no overrides but are not approved yet (at most 2 per check, once per flag per shift). A ✅ from a listed approver makes the flag due at once; it then goes through the normal workflow and SonarQube gate, and the bot replies when it merges or is blocked. State lives in `runs/<shift>/discord-approvals.json`; the token is never logged.

Keys come from the environment only and never appear in the logs.

```powershell
npm ci --ignore-scripts
npm test                                   # crew tests and the sample-app tests
npm run shift -- --shift night-01 --hours 6 [--interval-minutes 10]
```

CI needs the `SONAR_TOKEN` secret and the `SONAR_PROJECT_KEY` and `SONAR_ORGANIZATION` variables. The scan runs on pushes to `main`, on manual runs of `main`, and on pull requests from this repository's `night-shift/**` branches (the free plan analyses only `main` and pull requests).

### Running it on another repository

`npm run shift -- --shift night-01 --target <path>` works on another git checkout instead of this one. The checkout's own `night-shift.config.json` says what the crew may touch, its `origin` remote and its approvals file are used, and the run folder `runs/<shift>/` is written inside it. Without `--target` nothing changes.

`<path>` may also be just the folder name. The target must sit directly inside `NIGHT_SHIFT_TARGETS` (default: the folder that holds this checkout): not elsewhere, not in a nested folder, not via `..`, and not as a symbolic link. This way a wrong or injected argument cannot send the crew to another folder on the machine. Set `NIGHT_SHIFT_TARGETS` to the folder that holds your checkouts to change it.

The crew stops before it does anything if the path is not a folder, is not a git checkout, has no `night-shift.config.json`, or the config has a bad value.

Two settings are required with `--target`, and the crew never falls back to this repository's: `GITHUB_REPOSITORY` (`owner/repo` of the target) and `SONAR_PROJECT_KEY` (its SonarQube Cloud project). Every prompt, log line, report and Discord link then uses the target's folders, test command, repository and project.

An example `night-shift.config.json` for a CommonJS app with its code in `app/`, its toggles in `config/default.yaml` and its tests in `test/unit/`:

```json
{
  "app": {
    "root": ".",
    "src": "app",
    "test": "test/unit",
    "approvals": "config/approvals.json",
    "alsoSearch": ["config/default.yaml"],
    "testFilePattern": "\\.test\\.js$"
  },
  "commands": {
    "test": { "args": ["{root}/node_modules/mocha/bin/mocha.js", "--recursive", "test/unit"], "env": { "NODE_PATH": "." } }
  },
  "flagUsage": "The code reads a toggle as featureToggle.isEnabled(featureToggles, 'ft_x'); the toggles are set in config/default.yaml."
}
```

All keys are optional and default to this repository's behaviour (the `sample-app` folders and `npm test`). Paths are relative to the checkout, and a path outside it or with `..` is refused.

- `app.root`: the folder the crew may change. `"."` means the whole repository.
- `app.src`, `app.test`, `app.approvals`: the code, the tests and the approvals file. All three must be inside `app.root`.
- `app.alsoSearch`: extra files or folders where the flag must disappear too, such as a toggle file. They count for the search, for "flag still appears" and for what the crew may change. The approvals file never counts.
- `app.testFilePattern`: a regular expression for test file names.
- `commands.test`: the arguments (and optionally environment variables) of the command that replaces `npm test`. It runs with this Node binary, never through a shell, in the flag's worktree. `{root}` in an argument means the target checkout, because `node_modules` live there and the worktree has none.
- `commands.guard`: the same shape, for the behaviour guard, which runs the tests on the base against the changed source. Without it the guard uses Node's own test runner (`--test --test-reporter=tap --test-skip-pattern={skip}`), which suits tests written for `node:test`; for another runner, set it. The crew adds the guard folder's test files to the arguments. `{skip}` is replaced with a regular expression that matches the `legacyTests` titles (special characters escaped), or the `legacy behaviour (flag <name>)` rule when a flag lists none.
- `flagUsage`: one sentence on how this codebase reads a flag. The Scout and Tirion get it in place of the `isEnabled("<flag>", ...)` wording.

`legacyTests` is set per flag in the approvals file, by the person who approves the flag:

```json
{ "name": "ft_probate_fee_increase_2026", "type": "boolean", "retirementApproved": true, "approvedAfterMinutes": 0,
  "legacyTests": ["charges the old fee when the increase is switched off"] }
```

It lists the exact titles of the tests that check only the behaviour being removed (the flag's `states` are as for any flag and left out here). The behaviour guard skips those tests and nothing else, and Tirion is told to delete exactly those. The titles never come from Tirion or the Scout. A flag with an empty or malformed list is skipped, not guessed at.

What the target must provide:

- A `main` branch with the approvals file committed on it. The crew branches from, and merges into, `origin/main`.
- Its dependencies installed in the checkout you pass, so that the `{root}` commands can run. Without them every test fails and the crew blames the change.
- SonarQube Cloud and GitHub Actions running on pull requests from `night-shift/**` branches, as they do here. SonarQube's GitHub app needs access to the target repository. The crew merges only when both pass on the exact commit it pushed.
- A `GITHUB_TOKEN` for the target repository, with Contents and Pull requests read and write (Actions read for a private repository).

The guards are the same as for this repository: scope, the review rules, the test-change hold on repairs, the exact-commit check and failing closed on a missing SonarQube analysis. Offline tests cover them on a small fixture repository (`test/external-guards.test.mjs`, `test/external-shift.test.mjs`); for a real run, see [On a real codebase](#on-a-real-codebase-a-fork-of-an-hmcts-app).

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

Tirion wrote most of the code from the prompts in [`docs/prompts/`](docs/prompts/); the changes made without it are listed too. Every session, including the ones that stopped early, is listed in [`docs/tirion-sessions.md`](docs/tirion-sessions.md). Claude Code wrote the design brief ([`docs/design.md`](docs/design.md)) and the prompts and reviewed the results. Earlier, Codex helped set up the repository.
