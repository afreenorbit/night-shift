# Graveyard Crew: feature-flag cleanup overnight

While your team sleeps, Graveyard Crew removes feature flags that a person has approved for retirement and fixes open SonarQube issues, one pull request at a time. **Tirion** writes every change, **SonarQube** and the tests decide whether it can merge, and **Omega** saves each finished step, so a crash does not start the night again.

**[Watch the demo (2:56)](https://youtu.be/IkIZ-KBc7C0)** · [All six runs](runs/README.md) · [Today's run log](runs/realapp2-20261223/shift-log.md) · [Screenshots, run by run](docs/screenshots/README.md) · [What we built](docs/what-we-built.md)

## Six six-hour runs, three of them on real apps

**57 pull requests merged, 47 of them on two real apps we did not write.**

| Run (IST) | Code | Merged | Failed | SonarQube on `main` at the end | Records |
|---|---|---|---|---|---|
| 23 Dec 14:19 → 20:19 | probate-frontend again, with one planned kill | **20** cleanups; 1 large flag held for a person | 2 | **failed: the crew stopped itself** | [log](runs/realapp2-20261223/shift-log.md) · [report](runs/realapp2-20261223/morning-report.md) · [details](docs/runs.md#run-6-realapp2-20261223-on-the-bigger-real-app) |
| 22 Dec 23:42 → 23 Dec 07:57, with a 78-minute pause | [probate-frontend](https://github.com/afreenorbit/probate-frontend), 15,700 lines | **20**: 4 flags, 16 cleanups | 1 | **failed: the crew stopped itself** | [log](runs/bigapp-20261222/shift-log.md) · [report](runs/bigapp-20261222/morning-report.md) · [timeline](docs/screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/255-bigapp-timeline-final.png) |
| 22 Dec 17:40 → 23:40 | [probate-caveats-frontend](https://github.com/afreenorbit/probate-caveats-frontend), 4,200 lines | **7**: 3 flags, 4 cleanups | 1 | passed | [log](runs/realnight-20261222/shift-log.md) · [report](runs/realnight-20261222/morning-report.md) · [timeline](docs/screenshots/run-4_22-Dec_1740-2340_evening_real-app/153-realnight-timeline-final.png) |
| 21 Dec 17:27 → 23:27 | our sample app | 5 flags | 0 | passed | [log](runs/evening-20261221/shift-log.md) · [report](runs/evening-20261221/morning-report.md) · [details](docs/runs.md#the-evening-run-evening-20261221-6-hours-unattended) |
| 21 Dec 02:17 → 10:00, laptop asleep 08:08 to 10:00 | our sample app | 5 flags | 0 | passed | [log](runs/night-20261221/shift-log.md) · [report](runs/night-20261221/morning-report.md) · [details](docs/runs.md#the-overnight-shift-night-20261221) |
| 20 Dec 18:54 → 21 Dec 00:54 | our sample app | 1 flag, verified locally | 0 | not used yet | [records](runs/unattended-20261220/) |

The two real apps are our forks of UK courts services that we did not write (MIT; we are not affiliated with HMCTS, and nothing was sent to them). We approved their flags ourselves and assumed that they are always on. Nobody guided the crew during a run.

## One real flag, start to finish

`ft_pcq_token` is a real toggle in [our fork](https://github.com/afreenorbit/probate-caveats-frontend) of a UK courts app that we did not write (MIT, not affiliated with HMCTS). On 22 Dec 2026 the crew removed it in about four minutes, with nobody helping:

| Time (IST) | Who | What happened |
|---|---|---|
| 18:01 | Scout | Found 5 mentions in 4 files and wrote a brief |
| 18:03 | **Tirion** | Removed the flag, and **corrected the brief**: following it literally would have left the page waiting forever |
| 18:03 | Checks | The app's own unit tests passed; [PR #9](https://github.com/afreenorbit/probate-caveats-frontend/pull/9) opened |
| 18:05 | **SonarQube** | Analysed that exact commit: gate passed, 0 new issues, 100% coverage on new code |
| 18:05 | Merger | Merged into `main` as `5ec7010`, and posted it to Discord |

| | |
|---|---|
| ![Tirion corrects the brief](docs/screenshots/run-4_22-Dec_1740-2340_evening_real-app/120-realnight-tirion-session-pr9-caught-scout.png) | ![SonarQube passes PR 9](docs/screenshots/run-4_22-Dec_1740-2340_evening_real-app/118-realnight-pr9-sonar-coverage-100.png) |
| Tirion's own session record | SonarQube on PR #9 |
| ![Omega's saved steps](docs/screenshots/run-4_22-Dec_1740-2340_evening_real-app/121-realnight-omega-flag-run-complete.png) | ![An edit Tirion was not allowed to make](docs/screenshots/run-4_22-Dec_1740-2340_evening_real-app/122-realnight-tirion-denied-private-key.png) |
| Omega: every step saved before the next one starts | What it must not do: an edit to a private key, denied |

### The next flag: the crew's guard said "too much"

At 19:41 the same shift started on `ft_enable_webchat`. Tirion's first change passed the tests it left in place, but it had also deleted a shared helper and that helper's two passing tests. The crew runs `main`'s own tests against every flag removal, so it refused, before anything was pushed. Tirion's second round put both back and removed only the flag: 3 files, 2 lines added, 7 removed. [PR #10](https://github.com/afreenorbit/probate-caveats-frontend/pull/10) passed SonarQube and merged at 19:46. The first change would not have broken the app; it went further than the person had approved.

| | |
|---|---|
| ![Tirion's second round](docs/screenshots/run-4_22-Dec_1740-2340_evening_real-app/136-realnight-tirion-pr10-second-round.png) | ![The final change](docs/screenshots/run-4_22-Dec_1740-2340_evening_real-app/138-realnight-pr10-diff.png) |
| Tirion explains what the guard flagged and what it put back | What was merged |

## The latest run: killed, caught, then stopped by itself

On 23 Dec the crew worked on the bigger app again, for six hours. It merged 20 cleanups and fixed 38 SonarQube issues. The hard part was one large flag, [`ft_will_condition`](https://github.com/afreenorbit/probate-frontend/pull/28), with 34 mentions in 16 files:

| Time (IST) | What happened |
|---|---|
| 14:20 | We killed the crew with 9 files half changed. It started again and carried on |
| 14:28 | Tirion had edited an existing test so that its change would pass. The crew also runs `main`'s own tests. They failed, so **it refused the change** |
| 14:35 | Tirion put the test back and fixed the code |
| 14:38 | GitHub's tests and SonarQube passed, but 17 files is too many to merge alone, so **it left the decision to a person** |

A person reviewed that change after the run and merged it.

Later, SonarQube failed `main` because of repeated code, and the crew stopped starting new work. Three things did not go well: two more cleanups were merged before the crew noticed, another flag failed after Tirion lost its connection, and an earlier start of this run found a bug in the crew, which we fixed first. After the run, Tirion [fixed the repeated code](https://github.com/afreenorbit/probate-frontend/pull/49) and `main` passes again. [The whole story](docs/runs.md#run-6-realapp2-20261223-on-the-bigger-real-app)

| | |
|---|---|
| ![Killed, then back at the same flag](docs/screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/293-terminal-killed-mid-edit-and-back.png) | ![The crew held PR 28 for a person](docs/screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/301-github-pr28-held-by-the-crew.png) |
| Killed at 14:20, then back at the same flag | All checks passed, and it still asked for a person |

## The overnight run: 20 merged, then it stopped itself

On the night of 22 Dec the crew worked on an app almost four times larger. It merged 20 pull requests, fixed 27 SonarQube issues and removed four real flags. The video follows one of them, [`ft_probate_fee_increase_2026`](https://github.com/afreenorbit/probate-frontend/pull/10): found at 02:07, merged at 02:14.

- **It was paused once, and carried on.** At 00:34 a script stopped the crew because our Claude plan had almost run out. At 01:52 the same command continued the same job from its saved step, and ran for another six hours.
- **At 03:34 it stopped merging.** Two cleanups had made the same edit in two almost identical old files. Each pull request passed on its own, but together they pushed duplicated new code on `main` over SonarQube's limit. The crew started nothing new, said so in Discord, and kept checking every 10 minutes until the shift ended.
- **One job failed, as it should.** Tirion's permission rules refused to edit a private key file, and the report says exactly that.

| | |
|---|---|
| ![The morning report in Discord](docs/screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/259-bigapp-discord-morning-report.png) | ![SonarQube: the gate on main failed](docs/screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/257-bigapp-sonar-main-final.png) |
| The report the team wakes up to | Why it stopped: the gate on `main` |

### What we found when we checked its work

We read the night's changes in the morning. These went wrong. Tests and SonarQube had missed the first one:

1. **The upload page lost a message.** In [PR #12](https://github.com/afreenorbit/probate-frontend/pull/12), a small cleanup changed how one upload error was handled. A file over 10 MB then gave a general error instead of "The selected file must be smaller than 10MB". We wrote four tests that showed it, and Tirion fixed it in [PR #23](https://github.com/afreenorbit/probate-frontend/pull/23).
2. **The duplicated code behind the red gate.** [PR #24](https://github.com/afreenorbit/probate-frontend/pull/24) moved the repeated lines from eight pages into one tested helper, and SonarQube passed `main` again.
3. **A bug in our own crew.** The 00:34 stop landed while git was creating a worktree. After the restart the crew reused the half-made folder, and one cleanup had to be done twice. It now spots such a folder and rebuilds it ([PR #25](https://github.com/afreenorbit/night-shift/pull/25)).
4. **Another one, found the next morning.** Cleanup jobs had the same names every night, so on a second night three of them ran into branches left from the first and failed. Their names now include the start of the shift ([PR #26](https://github.com/afreenorbit/night-shift/pull/26)).

## Pull the plug

We tested that fix on the bigger app on 23 Dec: one real flag, `ft_pcq`, and three hard kills of the whole process tree at the worst moments we could think of. After each kill we ran the same command again.

| Killed (IST) | While | What the restart did |
|---|---|---|
| 08:18:10 | git was creating the worktree | Rebuilt the half-made folder |
| 08:18:45 | Tirion was editing | Went back to the last saved step and let Tirion start its change again |
| 08:29:51 | the crew was waiting for SonarQube | Kept the finished change: same commit, same pull request, Tirion not called again |

At 08:32 SonarQube passed [PR #26](https://github.com/afreenorbit/probate-frontend/pull/26) with 0 issues, and the flag merged once. Records: [kill times](runs/plug-bigapp-20261223/kills.log) · [shift log](runs/plug-bigapp-20261223/shift-log.md)

| | |
|---|---|
| ![Three restarts, then merged, in Discord](docs/screenshots/pull-the-plug_23-Dec_0818-0832_bigger-real-app/276-discord-plug-bigapp-three-restarts-then-merged.png) | ![PR 26 merged](docs/screenshots/pull-the-plug_23-Dec_0818-0832_bigger-real-app/271-plug-bigapp-pr26-files.png) |
| Discord: three restarts, then merged | One pull request, merged once |

It has also been killed on our sample app [while Tirion was editing, while waiting for SonarQube and just before a merge](docs/runs.md#killed-three-more-times-live-livekill-20261222). Each time it carried on after the last finished step and merged exactly once. `npm run plug-test -- --every-step` repeats that offline at all nine step boundaries, and `npm run plug-test -- --during-repair` kills it in the middle of a repair.

## SonarQube says no

Retiring `loyalty_tiers_v1` exposed a sort bug that we had [planted before the shift](docs/seeded-sonar-issues.md). SonarQube failed [PR #14](https://github.com/afreenorbit/night-shift/pull/14), the crew held it and sent the issue back to Tirion, and the second version passed. Then **our own review found that the fix had satisfied the rule and kept the bug**, with the test rewritten to match. [PR #16](https://github.com/afreenorbit/night-shift/pull/16) fixed it properly. Since then, a repair that changes tests [waits for a person](docs/repair-verification.md). The next time the trap came up, Tirion [fixed the bug itself in one line](https://github.com/afreenorbit/night-shift/pull/19).

| | |
|---|---|
| ![SonarQube rejects PR 14](docs/screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/40-github-pr14-sonar-rejected.png) | ![Tirion's one-line fix in PR 19](docs/screenshots/pull-the-plug_22-Dec_sample-shop/77-github-pr19-one-line-fix.png) |
| PR #14, rejected live at 21:35 | PR #19: the same trap, fixed properly |

## The morning report, five ways

Every report comes from the same run record in five forms: a Discord message, an email digest (written, not sent), a one-page dashboard, a voice note and a comic. Each one says what went wrong and what needs a person.

| | |
|---|---|
| ![The comic in Discord](docs/screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/261-bigapp-discord-comic.png) | ![The voice note and dashboard in Discord](docs/screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/262-bigapp-discord-voice-dashboard.png) |
| The comic | The voice note, dashboard and digest |

Try them: [dashboard](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/bigapp-20261222/report/dashboard.html) · [voice note](runs/bigapp-20261222/report/voice-note.mp3) · [comic](runs/bigapp-20261222/report/comic.png) · [email](https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/bigapp-20261222/report/digest.html)

## Who does what

| Role | Job |
|---|---|
| Supervisor | Checks every 10 minutes for approved flags, open SonarQube issues and the gate on `main` |
| Scout | Finds every use of the flag and writes the brief |
| **Tirion** | Writes the change in its own git worktree, and may refuse |
| Checks | Only allowed files changed, the flag is gone, the app's tests pass, and `main`'s own tests still pass |
| **SonarQube** and Gatekeeper | The exact commit must pass; otherwise it goes back to Tirion, twice at most |
| Merger | Reads both results again, then merges the pull request; it never pushes to `main` |
| Reviewer | Writes the notes for the morning report |

Scout, Gatekeeper and Reviewer are AI agents that write briefs and notes. They do not decide what merges; fixed rules do.

**Omega** runs these steps and saves each one. A person approves each flag first, in a file or with a ✅ in Discord. Large changes, deleted files and changes to CI or approvals wait for a person. More: [how it works](docs/how-it-works.md).

## Running it

You need Node.js 22.18 or later, [Tirion](https://www.tirioncode.com/reference/getting-started/install/), and the keys listed in [the setup guide](docs/setup.md), in `.env`.

```powershell
npm ci --ignore-scripts
npm test
npm run shift -- --shift night-01 --hours 6
```

To try the restart, close the window and run the same command again. To use it on another repository, add `--target <folder>` and a [config file](docs/setup.md#running-it-on-another-repository).

## What it can't do yet

- **It does not know when a model plan runs out.** Tirion would fail and jobs would use up their tries. We wrote a small script to pause it for that.
- **It depends on the app's tests.** The upload bug above got through because no test sent a file that was too big.
- **Small cleanups are still small.** Several of them only mark an ignored promise with `void`, or swap `isNaN` for `Number.isNaN`.
- **SonarQube needs a few minutes to check `main` after a merge**, so one more change can start before a failure shows. In run 6 it was two. Since then, [Tirion made the crew](docs/prompts/37-read-main-before-every-job.md) read `main` before every job, not only every 10 minutes.
- **A cleared warning is not always a better program.** In [PR #45](https://github.com/afreenorbit/probate-frontend/pull/45) SonarQube's slow-pattern warning went away, but the new pattern is not faster.
- **It works on one change at a time**, so a night is about 20 small changes.

## More

[Every run in detail](docs/runs.md) · [What we built](docs/what-we-built.md) · [SonarQube, live](https://sonarcloud.io/summary/new_code?id=afreenorbit_night-shift) · [Every Tirion session](docs/tirion-sessions.md) · [How it works](docs/how-it-works.md) · [Setup](docs/setup.md)

Tirion wrote most of the code from the prompts in [`docs/prompts/`](docs/prompts/). Every session, including the ones that stopped early, and every change made without it is in [`docs/tirion-sessions.md`](docs/tirion-sessions.md). Claude Code wrote the [design brief](docs/design.md) and the prompts and reviewed the results. Earlier, Codex helped set up the repository.
