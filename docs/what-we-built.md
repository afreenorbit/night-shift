# What we built

[Back to the README](../README.md). Each heading is one part of the project, followed by what we did and where to see it. Bugs that we planted on purpose are marked as planted.

## The basics

| Point | What we did |
|---|---|
| Public repo | [night-shift](https://github.com/afreenorbit/night-shift/), started on 20 Dec 2026 |
| SonarQube passing on `main` | [See it live](https://sonarcloud.io/summary/new_code?id=afreenorbit_night-shift). It is checked after every push |
| Agents running on Omega | [One saved workflow per flag](../src/flag-workflow.mjs), run by [a supervisor](../src/shift.mjs) |
| Working on their own for 6 hours | [Six six-hour runs](../runs/README.md): two overnight, four by day or evening |
| Pull the plug | Six live kills on a real app ([three](../runs/plug-bigapp-20261223/shift-log.md), [two](../runs/realapp-20261223/shift-log.md) and [one during run 6](../runs/realapp2-20261223/shift-log.md)), four more [on](../runs/livekill-20261222/shift-log.md) [our sample shop](../runs/plug-20261221/shift-log.md), and offline tests of all nine steps and of a kill in the middle of a repair |
| Demo video | [Watch it](https://youtu.be/IkIZ-KBc7C0), 2:56, with narration and captions |

## Tirion and SonarQube

**Tirion built most of the crew.** We gave it [45 written prompts](prompts/). [Every session is listed](tirion-sessions.md), including the ones that stopped early, and so are the changes made by hand.

**Tirion writes every change the crew makes.** Its session id is in each pull request, for example [PR #9](https://github.com/afreenorbit/night-shift/pull/9).

**SonarQube finds problems, and they get fixed:**

- *In real apps:* in the last three runs, the crew fixed 71 SonarQube issues that were already in two UK courts apps we did not write. It also removed 7 of their flags. That was 47 pull requests. Most of the fixes are small.
- *In our own code:* SonarQube rejected [PR #18](https://github.com/afreenorbit/night-shift/pull/18) with 5 issues, 4 of them about unsafe file paths. Tirion fixed them, and it passed.
- *In our own code:* the code for the morning report brought 5 issues onto `main`. The crew noticed by itself and started no new flags until Tirion had fixed them.
- *Planted:* a sorting bug hidden behind a flag. SonarQube failed [PR #14](https://github.com/afreenorbit/night-shift/pull/14), and the crew sent it back to Tirion. The second version passed and was merged, but **our own review found that it had kept the bug** and changed the test to match. We fixed it in [PR #16](https://github.com/afreenorbit/night-shift/pull/16).
- *Planted:* the same kind of bug the next day. SonarQube failed [PR #19](https://github.com/afreenorbit/night-shift/pull/19), and this time Tirion fixed the bug itself in one line, without touching a test.

[How we planted the bugs](seeded-sonar-issues.md)

**SonarQube passes on real code:** about 6,000 lines, 0 open issues, 93% covered by tests.

| | |
|---|---|
| ![SonarQube rejects PR 14](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/40-github-pr14-sonar-rejected.png) | ![Tirion's one-line fix in PR 19](screenshots/pull-the-plug_22-Dec_sample-shop/77-github-pr19-one-line-fix.png) |
| SonarQube says no to PR #14 | PR #19: the bug itself fixed, in one line |

## Omega

**Each agent has one job and passes its work on:** Supervisor, Scout, Tirion, Checks, Gatekeeper, Merger and Reviewer. [What each one does](../README.md#who-does-what)

**Finished work is saved and not repeated:**

- *During run 6, 23 Dec:* we killed the crew with 9 files half changed. It [went back to the same flag](screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/293-terminal-killed-mid-edit-and-back.png) and carried on.
- *On a real app, 23 Dec:* we force-stopped the crew three times during one flag: while it was setting up, while Tirion was editing, and while it waited for SonarQube. The flag was merged once, in [one pull request](https://github.com/afreenorbit/probate-frontend/pull/26), and Tirion's finished change was not made again.
- *On our sample shop, 21 and 22 Dec:* four more live kills. [Each flag carried on and was merged once](runs.md#killed-three-more-times-live-livekill-20261222).
- *Offline, with stand-in services:* killed after each of its nine steps, with nine passes. To try it, run `npm run plug-test -- --every-step`. It needs no keys and takes about 4 minutes.

**The kills and live runs also found bugs in our crew, now fixed:** a repair that git refused to push ([PR #31](https://github.com/afreenorbit/night-shift/pull/31)), a leftover git lock, a half-made folder ([PR #25](https://github.com/afreenorbit/night-shift/pull/25)) and a report that lost its attachments ([PR #21](https://github.com/afreenorbit/night-shift/pull/21)).

**Long runs with a log you can read:** every line has a time and says which agent did it. For example, [the 6-hour evening run on 21 Dec](../runs/evening-20261221/shift-log.md) made 37 checks and merged 5 pull requests with no restarts.

| | |
|---|---|
| ![Three restarts, then merged, in Discord](screenshots/pull-the-plug_23-Dec_0818-0832_bigger-real-app/276-discord-plug-bigapp-three-restarts-then-merged.png) | ![The last run, on a timeline](screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/255-bigapp-timeline-final.png) |
| Three restarts, then merged | The last overnight run |

## Tirion, SonarQube and Omega together

Omega hands every change to Tirion, and nothing merges until SonarQube passes.

- If SonarQube or the tests find a problem, it goes back to Tirion, twice at most. Then the crew checks again.
- If the crew can't get SonarQube's result for that exact change, it doesn't merge.
- If `main` moved in the meantime, the change is checked again on top of it.
- When no flag is waiting, the crew fixes open SonarQube issues the same way.
- If SonarQube fails `main`, the crew starts nothing new. This happened live at 03:34 on 23 Dec, and again at 17:39 the same day. That second time, it merged two more changes before it noticed. Now it reads `main` before every job.

![SonarQube failed main, so the crew stopped](screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/257-bigapp-sonar-main-final.png)

## Leaving it running

**The job is real.** Old feature flags pile up in most codebases, and nobody wants to clean them up.

**People decide.** A flag is removed only after a person approves it, in a file or with a ✅ in Discord. Large changes, deleted files and changes to the approvals wait for a person. In run 6, a change to 17 files [passed every check and was still held](https://github.com/afreenorbit/probate-frontend/pull/28).

**It checks behaviour, not only the flag.** The original tests must still pass, unedited. In run 6 this [caught Tirion editing a test](runs.md#the-big-flag-killed-refused-fixed-then-left-for-a-person) so that its change would pass. The crew sent it back, and Tirion fixed the code. When we ran this check on our earlier merged changes, it caught [one where Tirion had dropped an input check](https://github.com/afreenorbit/night-shift/pull/4). The tests and SonarQube had missed it.

**A repair can't quietly change a test.** After PR #14 we added a rule: if a flag repair changes a test, the crew stops and asks a person. [We replayed the bad change, and it was held](repair-verification.md). This rule for repairs has not had to block one in a live run yet.

**We checked its work on the real apps.** [What went wrong, and how it was fixed](../README.md#what-we-found-when-we-checked-its-work): a lost message on an upload page, repeated code and two bugs in the crew itself. On our first try on a real app, [we had to help by hand](runs.md#on-a-real-codebase-a-fork-of-an-hmcts-app).

| | |
|---|---|
| ![Approved in Discord, then merged](screenshots/discord-approval_21-Dec_1402-1427/23-discord-approval-to-merge.png) | ![SonarQube marks a real issue as fixed](screenshots/first-try-on-a-real-app_22-Dec/90-real-app-sonar-issue-fixed.png) |
| Approved with a ✅ in Discord, then merged | A slow search pattern in a real app, found and fixed |

## The morning report

It says what was merged, what went wrong and what needs a person. It comes in five forms: a Discord message, a one-page dashboard, a voice note, a comic and an email digest (written, not sent). [See all five](../README.md#the-morning-report-five-ways)

![The morning report in Discord](screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/259-bigapp-discord-morning-report.png)

## The demo video

[Watch it on YouTube](https://youtu.be/IkIZ-KBc7C0)

| Time | What it shows |
|---|---|
| 0:00 | The problem, and the crew in 35 seconds |
| 0:35 | The six six-hour runs |
| 0:52 | One real flag on a real app, from approval to merge |
| 1:43 | Run 3: SonarQube says no. Run 6: the crew catches an edited test |
| 2:07 | Pull the plug: a recording from run 6 (2:15), then after all nine steps |
| 2:27 | The morning report in Discord, and the other real app |
| 2:36 | Tirion building the crew, recorded in our terminal |
| 2:44 | The results of all six runs |
