# Every run in detail

[Back to the README](../README.md). The runs from 20 to 23 Dec 2026, with what went wrong in each.

## Run 6: `realapp2-20261223`, on the bigger real app

Started at 14:19 IST on 23 Dec 2026 on our copy of [probate-frontend](https://github.com/afreenorbit/probate-frontend), and left alone until it ended by itself at 20:19. We killed it once, on purpose. Log: [`shift-log.md`](../runs/realapp2-20261223/shift-log.md) · report: [`morning-report.md`](../runs/realapp2-20261223/morning-report.md) · [dashboard](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/realapp2-20261223/report/dashboard.html) · [timeline](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/realapp2-20261223/timeline.html) · [all 81 screenshots](screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/).

**20 cleanups merged (38 SonarQube issues) · 1 flag held for a person · 2 failed · 4 flags skipped, already removed · 31 checks · 1 restart · 6.0 hours**

- **No flag was merged by the crew in this run.** All 20 merges are small SonarQube cleanups. The two flags left in the app were large: one touched 16 files, the other 21.
- The second failure is the private key file that Tirion is not allowed to edit, as in runs 4 and 5.
- Tirion's sessions ended early 7 times. The crew used what they had written only when it passed every check.
- From 17:39 the crew started nothing new, because SonarQube was failing `main`. Three cleanups were left over. The report also lists `ft_stop_ihtonline` as not finished, but run 5 had already removed that flag.

![The morning report in Discord](screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/367-discord-morning-report.png)

### The first try found a bug in the crew

The shift first started at 13:18 as [`realapp-20261223`](../runs/realapp-20261223/shift-log.md). We stopped it at 14:09, so it does not count as a six-hour run.

| Time | What happened |
|---|---|
| 13:19 and 13:28 | We force-stopped the crew twice: while Tirion was editing, and while it waited for SonarQube. It carried on both times. It took two minutes to start again after the first stop, because of a mistake in our own start script |
| 13:30 | GitHub's tests failed on [PR #28](https://github.com/afreenorbit/probate-frontend/pull/28): 3 of the app's own tests, not planted by us. The crew sent it back to Tirion |
| 13:39 | Tirion fixed the two lines it had left out, without touching a test. The push then hung on a sign-in window on our laptop, so we restarted the crew |
| 13:56 | The repair was ready again, but git refused to push it. The crew's copy of the app tracked only `main`, so git could not compare the branch. **The flag failed although its repair was right** |
| 14:13 | Tirion fixed that in the crew's code. The new tests fail with the old code, with the same error ([PR #31](https://github.com/afreenorbit/night-shift/pull/31)) |

[The failed tests](screenshots/first-try-of-run-6_23-Dec_1318-1409_stopped-to-fix-a-bug/286-github-tests-failed-first-try.png) · [Tirion's repair](screenshots/first-try-of-run-6_23-Dec_1318-1409_stopped-to-fix-a-bug/289-tirion-ft_will_condition-repair.png) · [Discord](screenshots/first-try-of-run-6_23-Dec_1318-1409_stopped-to-fix-a-bug/292-discord-ft_will_condition-failed-push-refused.png)

### The big flag: killed, refused, fixed, then left for a person

`ft_will_condition` had 34 mentions in 16 files.

| Time | What happened |
|---|---|
| 14:20 | We force-stopped the crew with 9 files half changed. It started again and went back to Tirion's step |
| 14:28 | Tirion's change passed the app's unit tests, but only because it had added a line to two expected results in `test/unit/testSummary.js`. The crew also runs `main`'s own tests. They failed, so it refused the change. It would have left an extra empty field behind, not a bug that users would see |
| 14:35 | On the second try, Tirion put the test back and removed the rest of the flag's code |
| 14:38 | GitHub's tests and SonarQube passed. The crew still did not merge it: 17 files and 289 lines is over its limits, so it [asked for a person](https://github.com/afreenorbit/probate-frontend/pull/28) |
| After the run | A person read the change, brought it up to date with `main`, and merged it once every check had passed again. It is not one of the crew's 20 |

| | |
|---|---|
| ![Killed while Tirion was editing, then back](screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/293-terminal-killed-mid-edit-and-back.png) | ![The crew held PR 28](screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/301-github-pr28-held-by-the-crew.png) |
| Killed at 14:20, then back at the same flag | All checks passed, but it is too big to merge alone |

### The hardest flag: refused, and never pushed

`ft_excepted_estates` had 56 mentions in 21 files. In a trial, removing it had broken 54 of the app's tests. We approved it **without listing its old tests, on purpose**, to see if the crew would refuse the change.

It did, twice, and nothing reached GitHub. But this was not a fair test of Tirion. Its connection to Claude dropped during the first try, and the second session was cancelled before it changed anything. So the crew refused the same unfinished change twice.

[Tirion, first try](screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/317-tirion-r1-hard-flag.png) · [second try](screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/318-tirion-r2-hard-flag.png) · [Omega](screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/319-omega-hard-flag.png) · [Discord](screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/321-discord-hard-flag-failed-two-merges.png)

### The cleanups: small, and one that only cleared the warning

Between flags, the crew fixed SonarQube issues that were already in the app. Most were the same small edit, such as `isNaN` to `Number.isNaN`. Tirion kept the conversion to a number, so the pages behave as before.

[PR #45](https://github.com/afreenorbit/probate-frontend/pull/45) is worth a closer look. SonarQube had warned about a slow text pattern. The new pattern finds the same matches in all 4,741 texts of the app that we checked, and SonarQube's warning is gone. **But it is not faster.** In the worst case we tried, 40,000 open braces in a row, it took about 1.5 seconds; the old one took about 0.5. Real texts on this page are short, but they can include what a user typed. So we count this as a warning cleared, not as a speed or security fix.

### SonarQube failed `main`, and the crew stopped by itself

At about 17:26, SonarQube failed the app's `main`: 3.2% of the new lines were repeated code, and the limit is 3%. Nothing else failed. Two date-of-death pages already had almost the same block. [PR #46](https://github.com/afreenorbit/probate-frontend/pull/46) changed one line in one of them, so SonarQube counted the old copy as new. The pull request had passed on its own.

**The crew did not notice at once.** It reads `main` between jobs, at most every 10 minutes. It had last looked at 17:24, so it merged two more small cleanups (PRs #47 and #48). At 17:39 it saw the failure, said so in Discord and started nothing new.

**After the run, we fixed `main`.** Tirion moved the repeated checks into one shared place ([PR #49](https://github.com/afreenorbit/probate-frontend/pull/49)). The old and new pages gave the same result for 13,260 dates, and [SonarQube passes again](screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/373-sonarqube-main-green-after-the-run.png). This is our fix, not one of the crew's 20.

**And we fixed the crew.** It now reads `main` before every job. SonarQube still needs a few minutes after each merge, so one more change can start before a failure shows ([prompt 37](prompts/37-read-main-before-every-job.md)).

## The evening run: `evening-20261221`, 6 hours unattended

Started at 17:27 IST on 21 Dec 2026 with `npm run shift -- --shift evening-20261221 --hours 6 --interval-minutes 10` and left alone until it ended itself at 23:27. Log: [`runs/evening-20261221/shift-log.md`](../runs/evening-20261221/shift-log.md) · report: [`morning-report.md`](../runs/evening-20261221/morning-report.md) · [dashboard](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/dashboard.html).

**5 flags merged · 0 held · 0 failed · 12 skipped with reasons · 37 checks · 0 restarts · 6.0 active hours · `main` gate passed at every check**

| Flag | Pull request | Merged (IST) | SonarQube PR gate | Tirion rounds | Evidence |
|---|---|---|---|---|---|
| `order_notes_long` | [#11](https://github.com/afreenorbit/night-shift/pull/11) | 18:34 | passed, 0 issues | 1 | [PR](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/27-github-pr11-merged-by-crew.png) · [Actions](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/28-github-actions-pr11.png) · [diff](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/29-github-pr11-diff.png) · [Discord](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/30-discord-pr11-merged.png) |
| `legacy_coupon_format` | [#12](https://github.com/afreenorbit/night-shift/pull/12) | 19:38 | passed, 0 issues | 1 | [PR](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/31-github-pr12-merged-by-crew.png) · [Actions](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/32-github-actions-pr12.png) · [diff](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/33-github-pr12-diff.png) · [Discord](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/34-discord-pr12-merged.png) |
| `winter_banner_2025` | [#13](https://github.com/afreenorbit/night-shift/pull/13) | 20:37 | passed, 0 issues | 1 | [PR](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/35-github-pr13-merged-by-crew.png) · [Actions](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/36-github-actions-pr13.png) · [diff](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/37-github-pr13-diff.png) · [Discord](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/38-discord-pr13-merged.png) |
| `loyalty_tiers_v1` | [#14](https://github.com/afreenorbit/night-shift/pull/14) | 21:44 | **failed** (S2871), then passed | 1 + 1 fix round | see below |
| `saved_cart_30d` | [#15](https://github.com/afreenorbit/night-shift/pull/15) | 22:34 | passed, 0 issues | 1 | [PR](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/52-github-pr15-merged-by-crew.png) · [Actions](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/53-github-actions-pr15.png) · [diff](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/54-github-pr15-diff.png) · [Discord](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/55-discord-pr15-merged.png) |

Approvals arrived on a timer from `sample-app/flags/approvals.json` (one about every hour), and nobody gave the crew any input during the run. The laptop was in use meanwhile, for example to take the screenshots below as each pull request merged. Flags already retired on earlier nights were skipped as "already removed from the code"; two with inconsistent environment states, one unapproved and one control flag were skipped with those reasons.

### SonarQube said no, Tirion fixed it, and a review found the fix was wrong

The sort bug was planted before the shift to test the gate ([how](seeded-sonar-issues.md)). The rejection, the flawed fix and the review that caught it were not staged.

| Time | What happened |
|---|---|
| 21:32 | Tirion retires `loyalty_tiers_v1`. The kept branch calls `thresholds.sort()` with no compare function. Local checks pass; the crew opens [PR #14](https://github.com/afreenorbit/night-shift/pull/14). |
| 21:35 | **SonarQube fails the PR gate**: S2871, Reliability High. `[0, 500, 2000, 10000]` sorts as text, to `[0, 10000, 2000, 500]`. The crew does not merge and sends the issue to Tirion: fix round 1 of 2. |
| 21:39 | Tirion adds `String(a).localeCompare(String(b))`. SonarQube's gate passes (0 issues) and the crew merges at 21:44. |
| 21:50 | **Reviewing the merged change, we found the fix kept the bug**: a text compare function satisfies the rule but keeps the text order, and the fix round had rewritten the comment and the test to match. |
| 23:38 | After the shift, so `main` did not move under the crew: [PR #16](https://github.com/afreenorbit/night-shift/pull/16): Tirion sorts by value and the test pins `[0, 500, 2000, 10000]`, through its own Actions run and SonarQube gate. Fix rounds now tell Tirion to fix the defect, not the warning, and never to change a test's expected values to match flagged code ([c6e4ae6](https://github.com/afreenorbit/night-shift/commit/c6e4ae6)). |

| | |
|---|---|
| ![PR 14: SonarQube's gate failed](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/40-github-pr14-sonar-rejected.png) | ![SonarQube points at the sort](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/43-sonar-pr14-issue-code.png) |
| Captured live at 21:35, before the fix replaced SonarQube's comment | SonarQube Cloud: the issue, on line 10 |
| ![Tirion's fix round commit](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/48-github-pr14-fix-commit.png) | ![PR 16: fixed properly](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/68-github-pr16-loyalty-fixed-properly.png) |
| The fix round: rule satisfied, bug kept, test rewritten to match | The follow-up: sorted by value, gate passed, merged |

More for PR #14: [SonarQube issues](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/41-sonar-pr14-issues-found.png) · [gate failed](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/42-sonar-pr14-gate-failed.png) · [first commit](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/44-github-pr14-first-attempt-commit.png) · [merged PR](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/45-github-pr14-merged-by-crew.png) · [Actions](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/46-github-actions-pr14.png) · [diff](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/47-github-pr14-diff.png) · [gate passed](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/49-sonar-pr14-gate-passed.png) · [issue Fixed](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/50-sonar-pr14-issue-fixed.png) · [Discord](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/51-discord-pr14-merged.png) · [PR #16 diff](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/69-github-pr16-diff.png)

### What stops a bad repair now

In [PR #14](https://github.com/afreenorbit/night-shift/pull/14), a passing fix rewrote a test to expect the wrong order. After the shift we added a check before push. If a flag repair changes tests, the crew holds the PR for a person. Replaying the original patch left the remote unchanged. A numeric fix that preserved the tests went through.

[Verification results](repair-verification.md) · **216 tests passed** · **9/9 restart boundaries** · [Two independent npm/node-semver patch replays](repair-verification.md#independent-patches-from-npmnode-semver)

### What the report admitted

- The SonarQube rejection and the fix round, above.
- Every Tirion session exited "incomplete" with one to three failed tool calls (under `fail-on-ask`), though each change passed every check; the crew trusts its own checks, not Tirion's verdict.
- After each merge the crew could not fast-forward the original local checkout, because it had uncommitted edits to `README.md` and `docs/design.md`. Git refused rather than overwrite them. The merges on GitHub were unaffected.
- "Needs you: approve 1 waiting flag" refers to `returns_window_60d`, which had already been retired in the afternoon Discord demo ([PR #10](https://github.com/afreenorbit/night-shift/pull/10)); with no code left, a ✅ would only be skipped.

| | |
|---|---|
| ![Handover card in Discord](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/60-discord-evening-handover-card.png) | ![The report pack in Discord](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/63-discord-evening-report-pack.png) |
| 23:27, #night-shift: the handover card | Then the comic and the voice note, with the dashboard and digest as files |

## On a real codebase: a fork of an HMCTS app

On 22 Dec we pointed the crew at code we did not write: [our fork](https://github.com/afreenorbit/probate-caveats-frontend) of [`hmcts/probate-caveats-frontend`](https://github.com/hmcts/probate-caveats-frontend), a UK courts service with about 4,200 lines of JavaScript, its own mocha tests and its own [SonarQube project](https://sonarcloud.io/summary/overall?id=afreenorbit_probate-caveats-frontend&branch=main). This is a demo on a fork. We are not affiliated with HMCTS, nothing was sent to them, and we approved the flag ourselves.

| Job | Pull request | Result |
|---|---|---|
| Fix a SonarQube issue that was already in the app (S8786, a slow regular expression) | [#2](https://github.com/afreenorbit/probate-caveats-frontend/pull/2) | merged; SonarQube marks the issue **Fixed**, the app went from 87 open issues to 86 |
| Retire `ft_probate_fee_increase_2026`, keeping the 2026 fee | [#1](https://github.com/afreenorbit/probate-caveats-frontend/pull/1) | blocked on the first shift, merged on the second; no trace of the flag is left in the code, config or tests |
| Fix 3 SonarQube issues in `DateStep.js` (S7773) | [#3](https://github.com/afreenorbit/probate-caveats-frontend/pull/3) | merged; all 3 gone |
| Fix 2 SonarQube issues in the payment breakdown step (S7773) | [#4](https://github.com/afreenorbit/probate-caveats-frontend/pull/4) | **held**, still open: the gate had passed, but SonarQube read "pending" when the crew checked again just before merging, so it did not merge |
| Remove a private key from the repository (S6706, for `localhost`) | none | **failed, as it should**: nothing was published. The same job came up again that evening, and [Tirion's own session records](screenshots/run-4_22-Dec_1740-2340_evening_real-app/122-realnight-tirion-denied-private-key.png) explain all eight sessions. In five, its permission rules denied the edit to the key file. In the other three it changed nothing and said why: the app loads that key when it starts in development, and a real fix means a person replacing the key. The crew only reported "no files changed"; since [PR #23](https://github.com/afreenorbit/night-shift/pull/23) it gives the reason |

**Nobody planted that regular expression.** With the flag blocked, the crew's SonarQube janitor picked it up by itself. We compared the old and new versions separately: the same result on 500,000 random strings, and on 60,000 spaces the time fell from about 3 seconds to about 1 millisecond.

| | |
|---|---|
| ![The regular expression fix](screenshots/first-try-on-a-real-app_22-Dec/88-real-app-pr2-diff.png) | ![SonarQube marks it fixed](screenshots/first-try-on-a-real-app_22-Dec/90-real-app-sonar-issue-fixed.png) |
| PR #2: Tirion's one-line fix | SonarQube Cloud: status Fixed |
| ![The flag's diff](screenshots/first-try-on-a-real-app_22-Dec/92-real-app-pr1-diff.png) | ![PR 1 merged](screenshots/first-try-on-a-real-app_22-Dec/95-real-app-pr1-merged.png) |
| PR #1: the old fee path removed | PR #1: gate passed on the exact commit, then merged |
| ![Merged, failed and held in Discord](screenshots/first-try-on-a-real-app_22-Dec/99-real-app-discord-merged-failed-held.png) | ![PR 3 merged](screenshots/first-try-on-a-real-app_22-Dec/98-real-app-pr3-merged.png) |
| Discord: two merged, one failed, one held, each with its reason | PR #3: gate passed, 3 issues gone |

What it took, and what went wrong:

- **The first shift blocked the flag.** GitHub Actions could not install the app's packages: yarn's stricter check on public pull requests rejected an entry that was already in the app's lockfile. The crew used its two fix rounds and held the merge; Tirion did not touch the lockfile or the workflow to get a green check. We corrected the entry by hand on the fork and left the check on.
- **We forgot to install the app's packages** before the first start, so its tests could not run. We stopped the crew, installed them and resumed the same shift.
- **SonarQube could not see the fork's pull requests** until we gave its GitHub app access. The crew waited and did not merge without a verdict. We closed and reopened PR #2 to trigger its first analysis.
- **Every pull request here needed that nudge.** Even with access, SonarQube's automatic analysis did not start by itself on the commits we needed, so we closed and reopened each of the four by hand, once. On PR #4 that probably also started the second analysis that made the crew hold it. The crew's code, checks and merges were its own, but these two shifts were not unattended. On our own repository, analysis starts without help.
- **No coverage figure.** Automatic analysis does not import coverage, so the gate on the fork says nothing about it. The app's own unit tests ran on every change, in the crew's worktree and in GitHub Actions.
- **A green result for the wrong commit.** On the second shift, SonarQube passed PR #1 on the commit from the first shift and missed the new one. The crew ignored that result, because it accepts only the exact commit it pushed. We reopened PR #1 to get the right one analysed, and then the crew merged.

After these two shifts the app had 83 open issues: 79 are tests that SonarQube says have no assertion, which the crew did not touch.

Logs: first shift [log](../runs/realapp-20261222/shift-log.md) and [report](../runs/realapp-20261222/morning-report.md) · second shift [log](../runs/realapp2-20261222/shift-log.md) and [report](../runs/realapp2-20261222/morning-report.md). More: [PR #1 opened](screenshots/first-try-on-a-real-app_22-Dec/91-real-app-pr1-opened.png) · [Actions failed](screenshots/first-try-on-a-real-app_22-Dec/93-real-app-pr1-actions-failed.png) · [PR #2 merged](screenshots/first-try-on-a-real-app_22-Dec/89-real-app-pr2-merged.png) · [main's gate](screenshots/first-try-on-a-real-app_22-Dec/94-real-app-sonar-main.png) · [ratings](screenshots/first-try-on-a-real-app_22-Dec/100-real-app-sonar-ratings.png) · [first report in Discord](screenshots/first-try-on-a-real-app_22-Dec/96-real-app-discord-report.png) · [second report](screenshots/first-try-on-a-real-app_22-Dec/101-real-app-discord-second-report.png) and [details](screenshots/first-try-on-a-real-app_22-Dec/102-real-app-discord-second-report-details.png)

## Killed three more times, live: `livekill-20261222`

After that evening run, on 22 Dec, we ran a shorter shift to answer one question: does it survive a kill at *any* step? A script stopped the whole process tree with `taskkill /T /F` at a planned step, waited 20 seconds or less, and ran the same command again. Log: [`shift-log.md`](../runs/livekill-20261222/shift-log.md) · kills: [`kills.log`](../runs/livekill-20261222/kills.log) · report: [`morning-report.md`](../runs/livekill-20261222/morning-report.md).

| Killed at (IST) | During | Came back | Result |
|---|---|---|---|
| 11:30:47 | `free_returns_label`: Tirion was editing | after `workspace`, with a fresh Tirion session | [PR #17](https://github.com/afreenorbit/night-shift/pull/17) merged |
| 13:49:59 | `parcel_bands_v1`: waiting for SonarQube | after `build`: same commit, same pull request | [PR #19](https://github.com/afreenorbit/night-shift/pull/19) rejected, fixed, merged |
| 14:04:14 | `search_min_two_chars`: just before the merge step | after `publish` | [PR #20](https://github.com/afreenorbit/night-shift/pull/20) merged once |

**The same trap, a better fix.** `parcel_bands_v1` hid a second planted sort bug ([disclosed here](seeded-sonar-issues.md)). SonarQube failed the pull request, and this time Tirion fixed the bug itself in one line, `bands.sort((a, b) => a - b)`, and left the tests alone. The [repair guard](repair-verification.md) had nothing to hold. It has blocked the bad PR #14 patch in a replay, but it has not yet had to block one in a live shift.

| | |
|---|---|
| ![PR 19 rejected](screenshots/pull-the-plug_22-Dec_sample-shop/74-github-pr19-sonar-rejected.png) | ![PR 19 one-line fix](screenshots/pull-the-plug_22-Dec_sample-shop/77-github-pr19-one-line-fix.png) |
| SonarQube fails PR #19, minutes after the kill | Tirion's fix: one line, no test touched |
| ![PR 19 merged](screenshots/pull-the-plug_22-Dec_sample-shop/78-github-pr19-merged.png) | ![Restarts and merge in Discord](screenshots/pull-the-plug_22-Dec_sample-shop/82-discord-livekill-restarts-then-merged.png) |
| Red, green, merged | The same story in Discord |

What did not go to plan:

- **`gift_message_120` failed and was not published.** The laptop was at 19% battery and too slow, and a test with a 45 s limit timed out twice. The crew opened no pull request.
- **One kill does not count.** The one at 11:51 landed after that flag had already failed, so it proved nothing.
- **We paused the shift by hand** from 11:53 to 13:46, until the laptop was plugged in.
- **An accidental kill found a real bug.** We stopped the process while it was sending its report. The restart said "nothing to do", and the comic, voice note and dashboard never reached Discord. (The copies in [`report/`](../runs/livekill-20261222/report) were generated afterwards from the run record.) Tirion fixed it in [PR #21](https://github.com/afreenorbit/night-shift/pull/21) ([screenshot](screenshots/building-the-crew/87-github-pr21-merged.png)): a restart now sends the missing parts.

More: [PR #17](screenshots/pull-the-plug_22-Dec_sample-shop/71-github-pr17-merged-after-kill.png) · [PR #19 opened](screenshots/pull-the-plug_22-Dec_sample-shop/72-github-pr19-opened.png) · [still one commit after the kill](screenshots/pull-the-plug_22-Dec_sample-shop/73-github-pr19-one-commit-after-kill.png) · [the SonarQube issue](screenshots/pull-the-plug_22-Dec_sample-shop/75-sonar-pr19-issue.png) · [the rejected code](screenshots/pull-the-plug_22-Dec_sample-shop/76-github-pr19-rejected-diff.png) · [PR #20](screenshots/pull-the-plug_22-Dec_sample-shop/79-github-pr20-merged-after-kill.png) · Discord: [first restart](screenshots/pull-the-plug_22-Dec_sample-shop/80-discord-livekill-started-and-restart-1.png), [the failed flag](screenshots/pull-the-plug_22-Dec_sample-shop/81-discord-livekill-failed-flag.png), [restart before the merge](screenshots/pull-the-plug_22-Dec_sample-shop/83-discord-livekill-restart-before-merge.png), [the report](screenshots/pull-the-plug_22-Dec_sample-shop/84-discord-livekill-report.png)

## The overnight shift: `night-20261221`

The crew was started at 02:17 IST on 21 Dec 2026 with `npm run shift -- --shift night-20261221 --hours 6` and left alone. Full log: [`runs/night-20261221/shift-log.md`](../runs/night-20261221/shift-log.md); the report the team read in the morning: [`runs/night-20261221/morning-report.md`](../runs/night-20261221/morning-report.md).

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
- The first six-hour unattended run (Codex helping with setup, 20 Dec) is kept as well: [`runs/unattended-20261220/`](../runs/unattended-20261220/).

| | |
|---|---|
| ![Six crew pull requests, all merged](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/07-github-overnight-prs.png) | ![SonarQube: every pull request gate passed](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/11-sonar-pull-requests.png) |
| The crew's pull requests, each squash-merged by the crew through GitHub's API | SonarQube Cloud analysed every pull request; all gates passed |
| ![PR #6 with the Scout brief, Tirion summary and SonarQube comment](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/08-github-pr6-sonar-comment.png) | ![main gate after the shift](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/09-sonar-main-after-overnight.png) |
| PR #6: the Scout brief, what Tirion changed (including its "incomplete" status), the SonarQube bot's gate, and the merge | `main` after the shift: gate passed, 0 open issues, 92.5% coverage |

## SonarQube says no, the plug gets pulled: `plug-20261221`

Every pull request overnight passed on the first try, so the morning after (10:32 to 11:32 IST) a one-hour shift tested the two things a team would worry about. Log: [`runs/plug-20261221/shift-log.md`](../runs/plug-20261221/shift-log.md); report: [`runs/plug-20261221/morning-report.md`](../runs/plug-20261221/morning-report.md). **2 merged · 0 blocked · 0 failed · 1 restart.**

**1. Pull the plug, for real.** At 10:37:07, while the crew was waiting for SonarQube on PR #7 (`gift_wrap_option`), the whole process tree was killed with `taskkill /T /F`. There was no Ctrl+C and no chance to clean up. 45 seconds later the same command ran again. The new process took over the dead process's lock and logged `resuming (restart 1): gift_wrap_option after step build`. It did not run Tirion again: it reused the same commit (93b9996) and the same pull request, went back to waiting for SonarQube, and merged at 10:42.

**2. SonarQube rejects a change, and Tirion fixes it.** Removing a flag can expose a bug that the flag was hiding. [`docs/seeded-sonar-issues.md`](seeded-sonar-issues.md) shows how this one was planted, and also the first attempt that did not work. `vatBandsFooter` sorted with `bands.sort(legacy ? byRateAscending : undefined)`. SonarQube cannot see a bug in that form, and the tests didn't catch it, but with the flag off the footer read `0% / 20% / 5%`. Here is what happened when the crew retired `legacy_tax_table`:

| Time | What happened |
|---|---|
| 11:07 | Tirion's change leaves a plain `bands.sort()`. The crew's local checks pass (scope, flag gone, `npm test`). It opens [PR #9](https://github.com/afreenorbit/night-shift/pull/9). |
| 11:13 | **SonarQube fails the PR gate**: S2871, a CRITICAL reliability bug, "Provide a compare function to avoid sorting elements alphabetically". The crew does not merge. It logs `SonarQube fix round 1 of 2: sending 1 issue to Tirion`. |
| 11:17 | Tirion writes `bands.sort((a, b) => a - b)` and, without being asked, tightens the test to `assert.equal(vatBandsFooter(isEnabled), "0% / 5% / 20%")`. Pushed to the same pull request. |
| 11:24 | GitHub Actions pass, the gate passes with 0 issues, and the crew merges (6545bcc). The footer now reads `0% / 5% / 20%`. |

| | |
|---|---|
| ![Pull-the-plug run: kill and resume](screenshots/pull-the-plug_21-Dec_1032-1132_sample-shop/12-terminal-pull-the-plug.png) | ![Timeline with the restart marker](screenshots/pull-the-plug_21-Dec_1032-1132_sample-shop/14-timeline-plug-shift.png) |
| The kill and the resume, rendered from the real console output and shift log | `npm run timeline`: the dashed line is the restart; `legacy_tax_table` shows Tirion → SonarQube (failed) → Tirion → passed |
| ![PR 9: red cross on the first commit, green on the fix](screenshots/pull-the-plug_21-Dec_1032-1132_sample-shop/13-github-pr9-sonar-rejected-then-fixed.png) | ![Tirion's fix commit](screenshots/pull-the-plug_21-Dec_1032-1132_sample-shop/16-github-pr9-fix-commit.png) |
| PR #9: the first commit failed (✗), the crew's "Fix SonarQube findings" commit passed (✓), then the merge | Tirion's fix: a numeric comparator, and a test that checks the order |
| ![SonarQube issue on PR 9, fixed](screenshots/pull-the-plug_21-Dec_1032-1132_sample-shop/17-sonar-pr9-issue-fixed.png) | ![Overnight timeline](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/15-timeline-overnight-shift.png) |
| SonarQube Cloud: the S2871 bug on PR #9, now Fixed | The overnight shift's timeline, 02:17 onwards |

### It doesn't only report good news

`main` did not start out clean. Its first analysis failed the gate with 11 issues (some planted on purpose, see [docs/seeded-sonar-issues.md](seeded-sonar-issues.md)). Tirion fixed them through the same loop before the shift, and the gate turned green.

| | |
|---|---|
| ![main gate failed](screenshots/building-the-crew/01-sonar-main-gate-failed.png) | ![11 open issues](screenshots/building-the-crew/02-sonar-main-issues.png) |
| Before: the `main` gate failed | The 11 issues SonarQube found |
| ![main gate passed](screenshots/building-the-crew/03-sonar-main-gate-passed.png) | ![PR 1 checks](screenshots/building-the-crew/05-github-pr1-checks.png) |
| After Tirion's fix: passed | PR #1 (test shift 4): the tests and the SonarQube scan ran as checks |

## The morning report, five ways

Every format is generated by the crew at the end of the shift from the same run record (`runs/<shift>/shift.json`),
so they cannot disagree, and every one says what went wrong. Tonight's, from `evening-20261221`, posted to Discord at 23:27:

| Format | `evening-20261221` | |
|---|---|---|
| Discord message (handover card, details, then the files) | [morning-report.md](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/morning-report.md) | ![handover card](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/60-discord-evening-handover-card.png) [details](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/61-discord-evening-details-flags.png) · [what went wrong](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/62-discord-evening-what-went-wrong.png) · [files](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/64-discord-evening-report-files.png) |
| Email digest, every change linked | [rendered](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/digest.html) · [.eml](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/digest.eml) · [text](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/digest.txt) | [screenshot](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/66-evening-email-digest.png); written, not sent: sending needs a mail account |
| One-page dashboard | [rendered](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/dashboard.html) | ![dashboard](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/65-evening-dashboard.png) |
| Voice note read out by the crew (17 s) | [voice-note.mp3](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/voice-note.mp3) · [script](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/voice-note.txt) | edge-tts, with Windows' offline voice as fallback |
| Comic strip | [comic.png](https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/comic.png) | ![comic](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/67-evening-comic.png) |

The overnight run's pack, regenerated with `npm run report-pack -- --shift night-20261221`, was delivered at 10:00 in the morning:

| Format | `night-20261221` | |
|---|---|---|
| Discord message (handover card, then details) | [morning-report.md](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/morning-report.md) | ![handover card in Discord](screenshots/discord-approval_21-Dec_1402-1427/26-discord-handover-card.png) posted by the crew to #night-shift; this one is from the Discord approval run, and it says plainly that main's gate was failing at the time |
| Email digest, every change linked | [rendered](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/digest.html) · [.eml](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/digest.eml) · [text](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/digest.txt) | written, not sent: sending needs a mail account |
| One-page dashboard | [rendered](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/dashboard.html) | ![dashboard](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/20-report-dashboard.png) |
| Voice note read out by the crew | [voice-note.mp3](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/voice-note.mp3) · [script](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/voice-note.txt) | edge-tts, with Windows' offline voice as fallback |
| Comic strip | [comic.png](https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/report/comic.png) | ![comic](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/22-report-comic.png) |

At the end of a shift the crew posts the comic, the voice note, the dashboard and the digest to Discord as one message
after the report cards. Built by Tirion from [docs/prompts/16-morning-report-pack.md](prompts/16-morning-report-pack.md).
What we built, point by point: [what-we-built.md](what-we-built.md).

