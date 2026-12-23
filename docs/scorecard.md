# Graveyard Crew against the scorecard

Every claim links to evidence in this repository, on GitHub or on SonarQube Cloud. Seeded issues are marked as
seeded. Where something is not done yet, it says so.

## Stage 01: the basics

| Requirement | Evidence | Status |
|---|---|---|
| Public repo | [github.com/afreenorbit/night-shift](https://github.com/afreenorbit/night-shift), created 20 Dec 2026, during the hackathon | done |
| SonarQube quality gate passing | [SonarQube Cloud, main](https://sonarcloud.io/summary/new_code?id=afreenorbit_night-shift); ![main gate](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/09-sonar-main-after-overnight.png) | done, checked after every push |
| Agents running on Omega | `@future-agi/omega-core` 1.8.0: one checkpointed workflow per flag ([src/flag-workflow.mjs](../src/flag-workflow.mjs)), a supervisor ([src/shift.mjs](../src/shift.mjs)) | done |
| A 6-hour run log | **Five six-hour runs**, [all on one page](../runs/README.md) with their times and pauses. The judged run is [`evening-20261221`](../runs/evening-20261221/shift-log.md): 17:27 to 23:27 IST on 21 Dec 2026, one process, a check every 10 minutes, 5 merged, 0 restarts. The two on real apps are [`realnight-20261222`](../runs/realnight-20261222/shift-log.md) (7 merged, 1 failed) and [`bigapp-20261222`](../runs/bigapp-20261222/shift-log.md) (20 merged, 1 failed, paused once for 78 minutes) | done |
| Pull-the-plug test | Three hard kills on a real app during one real flag ([kill times](../runs/plug-bigapp-20261223/kills.log), [log](../runs/plug-bigapp-20261223/shift-log.md)), earlier live kills on the sample app ([plug-20261221](../runs/plug-20261221/shift-log.md), [livekill-20261222](../runs/livekill-20261222/shift-log.md)), and `npm run plug-test -- --every-step` (all 9 step boundaries pass) | done |
| Working demo video | [Graveyard Crew](https://youtu.be/QjWPg_qqIbY), 2:45, 1080p with narration and captions | done |

## 1. Tirion and SonarQube (25)

- **Tirion built most of the crew.** The modules came from prompts in [docs/prompts](prompts/), and every Tirion session is
  listed, including the ones that stopped, in [docs/tirion-sessions.md](tirion-sessions.md). Hand changes are listed
  there too.
- **Tirion writes every change the crew makes overnight.** Each flag change is a Tirion worker session whose id is in
  the pull request and the squash commit ([PR #9](https://github.com/afreenorbit/night-shift/pull/9)).
- **SonarQube issues found and fixed where you can see it:**
  - *Seeded:* a numeric `sort()` hidden behind a flag on main. When the crew retired the flag, SonarQube raised S2871
    (critical) on the pull request, failed the gate, and the crew sent it back to Tirion, which fixed it. Merged only
    after the gate passed. ![PR 9](screenshots/pull-the-plug_21-Dec_1032-1132_sample-shop/13-github-pr9-sonar-rejected-then-fixed.png)
    ![issue fixed](screenshots/pull-the-plug_21-Dec_1032-1132_sample-shop/17-sonar-pr9-issue-fixed.png) The seeding is documented in
    [docs/seeded-sonar-issues.md](seeded-sonar-issues.md).
  - *Seeded, live on 21 Dec 2026 at 21:35, unattended:* retiring `loyalty_tiers_v1` exposed a text `sort()`. SonarQube
    failed [PR #14](https://github.com/afreenorbit/night-shift/pull/14) (S2871) and the crew sent it back to Tirion.
    Captured before the fix replaced the comment: ![PR 14 rejected](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/40-github-pr14-sonar-rejected.png)
    ![issue](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/43-sonar-pr14-issue-code.png). **Our review then found that the fix round satisfied the rule
    but kept the bug** (a text compare function, with the test rewritten to match). [PR #16](https://github.com/afreenorbit/night-shift/pull/16)
    fixed it by value through its own gate, and fix rounds now forbid changing a test to match flagged code
    ([c6e4ae6](https://github.com/afreenorbit/night-shift/commit/c6e4ae6)). ![PR 16](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/68-github-pr16-loyalty-fixed-properly.png)
  - *Seeded, live on 22 Dec, fixed properly by the crew itself:* `parcel_bands_v1` hid the same kind of sort bug. SonarQube
    failed [PR #19](https://github.com/afreenorbit/night-shift/pull/19), and Tirion sorted by value in one line without
    touching a test. ![rejected](screenshots/pull-the-plug_22-Dec_sample-shop/74-github-pr19-sonar-rejected.png) ![fix](screenshots/pull-the-plug_22-Dec_sample-shop/77-github-pr19-one-line-fix.png)
  - *Not seeded:* SonarQube rejected our own [PR #18](https://github.com/afreenorbit/night-shift/pull/18), which lets the crew
    work on other repositories, with 5 issues (4 × S8707 path traversal, 1 × S2201). Tirion limited the target to one
    allowed folder, and the gate passed. ![PR 18](screenshots/building-the-crew/86-github-pr18-red-green-merged.png)
  - *Not seeded:* the crew's own five-format report pack brought 5 issues onto main (4 × S8786, 1 × S6544) and failed
    the gate on main. The crew noticed on its own and stopped starting flags; Tirion fixed them
    (sess_e6733e577a21923c), and the gate passed again.
  - *Not seeded:* SonarQube raised three S8786 issues (regexes that can backtrack super-linearly) on the crew's own new
    code at 8fdff6c. Tirion fixed them with tests in 1150c26
    ([prompt](prompts/15-sonar-findings-in-crew-code.md)).
- **The gate passes on real code:** the crew (about 4,700 lines with tests) and the storefront it maintains,
  with 200+ tests and new-code coverage above 90%.

  - *Not seeded, on real apps:* in the last two runs the crew fixed 33 open SonarQube issues that were already in two UK courts
    service apps we did not write, and retired 7 of their flags, in 27 pull requests. When two cleanups together pushed duplicated
    code on `main` over the limit, the gate failed and the crew started nothing new.
    ![main failed](screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/257-bigapp-sonar-main-final.png)

## 2. Omega (25)

- **Roles that hand work to each other:** Scout (brief), Tirion (worker), Checks, SonarQube, Gatekeeper, Merger,
  Reviewer, Supervisor. Each step is an Omega node and each hand-off is in the flag's `events.jsonl`.
  ![timeline](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/15-timeline-overnight-shift.png)
- **Progress saved, nothing finished repeated:** a real hard kill resumed after step `build` in the same pull request
  ([plug-20261221](../runs/plug-20261221/shift-log.md), ![terminal](screenshots/pull-the-plug_21-Dec_1032-1132_sample-shop/12-terminal-pull-the-plug.png)).
  The offline matrix kills at all 9 step boundaries. Its first run found a real bug: a kill inside `git add` left a
  git lock behind. That is now fixed ([docs/merge-guards.md](merge-guards.md)).
- **Three more live kills on 22 Dec** ([livekill-20261222](runs.md#killed-three-more-times-live-livekill-20261222)): while
  Tirion was editing, while waiting for SonarQube, and just before a merge. Each flag resumed after its last finished step
  and merged exactly once. A fourth kill landed too late to count. ![Discord](screenshots/pull-the-plug_22-Dec_sample-shop/82-discord-livekill-restarts-then-merged.png)
  An accidental kill also showed that a crash while the report was being sent lost its attachments; Tirion fixed that in
  [PR #21](https://github.com/afreenorbit/night-shift/pull/21).
- **Three kills during one real flag, on 23 Dec** ([plug-bigapp-20261223](../runs/plug-bigapp-20261223/shift-log.md)): while git was
  creating the worktree, while Tirion was editing, and while waiting for SonarQube. The first one had broken an earlier run
  ([PR #25](https://github.com/afreenorbit/night-shift/pull/25) fixed it). `ft_pcq` merged once, in one pull request, and Tirion's finished
  change was not made again. ![Discord](screenshots/pull-the-plug_23-Dec_0818-0832_bigger-real-app/276-discord-plug-bigapp-three-restarts-then-merged.png)
- **A long unattended run with a readable log:** each line is timestamped and names its role, and the morning report
  separates active time from pauses. The judged run [`evening-20261221`](../runs/evening-20261221/shift-log.md): 6 hours, 37 checks,
  5 pull requests (#11 to #15) merged by the crew, each with its PR page, Actions run, diff and Discord card in
  [screenshots](screenshots/). ![dashboard](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/65-evening-dashboard.png)

## 3. The two tools together (20): Best

Omega hands every change to Tirion, and nothing merges until SonarQube passes:

- SonarQube findings and GitHub Actions failures go back to Tirion for at most 2 fix rounds, then the crew checks
  again ([src/flag-workflow.mjs](../src/flag-workflow.mjs)).
- The crew fails closed: no analysis of the exact commit, a gate or issues it cannot read, or a main that moved
  since the checks all hold the merge.
- When no flag is due, the SonarQube janitor fixes open issues on main through the same gate.
- The pull request, the squash commit and the run record link every finding, fix, check and decision.

## 4. Would a real team leave this running? (20)

- **Repair safety after PR #14.** [Replay and reproduction steps](repair-verification.md) show the actual bad patch held before push, a source-only control allowed, and the same policy applied to two independent npm/node-semver patches. A clean clone with the guard applied passed [216 tests and all nine checkpoint restarts](repair-checks.txt).
- **It ran for two nights on real apps,** and [we checked its work afterwards](../README.md#what-we-found-when-we-checked-its-work): one lost
  upload message, duplicated code and one bug in the crew itself, each with its fix.
- **Its first try on a real codebase.** On our [fork of a UK courts app](runs.md#on-a-real-codebase-a-fork-of-an-hmcts-app) (not
  affiliated with HMCTS), the crew fixed a slow regular expression nobody had planted
  ([PR #2](https://github.com/afreenorbit/probate-caveats-frontend/pull/2)), cleared three smaller issues
  ([PR #3](https://github.com/afreenorbit/probate-caveats-frontend/pull/3)) and retired a real flag
  ([PR #1](https://github.com/afreenorbit/probate-caveats-frontend/pull/1)). It first blocked that flag because CI could not
  install the app's packages, later refused a green SonarQube result that belonged to an older commit,
  and held [PR #4](https://github.com/afreenorbit/probate-caveats-frontend/pull/4) when the gate read "pending" just before the merge. We had to
  reopen each pull request by hand to start SonarQube's analysis there.
  ![SonarQube: Fixed](screenshots/first-try-on-a-real-app_22-Dec/90-real-app-sonar-issue-fixed.png)
- **A real chore:** stale feature flags that a product owner approved for retirement.
- **Guarded behaviour, not just flag removal:** main's own tests run unedited on every change (the behaviour guard).
  Replayed on the 8 merged pull requests, it catches [PR #4](https://github.com/afreenorbit/night-shift/pull/4),
  where Tirion dropped a public function's input check and edited out the test for it. CI and SonarQube missed it.
- **Conservative review:** large changes, approval or CI files and deleted files wait for a person.
- **Tested on the latest main:** a branch that fell behind is rechecked on top of main before merging.
- **Explicit scope:** [night-shift.config.json](../night-shift.config.json).
- **Human approval in Discord:** a ✅ reaction from a listed approver.
- **An honest morning report:** it lists what went wrong and what needs you. It comes as a Discord message, an
  email digest, a one-page dashboard, a voice note and a comic
  ([README](runs.md#the-morning-report-five-ways)). Last night's pack is regenerated from its run record.
  ![dashboard](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/20-report-dashboard.png) ![comic](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/22-report-comic.png)
  ![digest](screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/21-report-email-digest.png) Tonight's arrived in Discord at 23:27: ![handover](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/60-discord-evening-handover-card.png)
  ![pack](screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/63-discord-evening-report-pack.png)
- **Approval to merge, through Discord:** on 21 Dec at 14:02 the crew asked for approval of `returns_window_60d`.
  A ✅ was seen at 14:17, Tirion retired the flag, and the crew opened
  [PR #10](https://github.com/afreenorbit/night-shift/pull/10). Actions and the SonarQube gate passed (0 new issues,
  100% coverage on new code), and the crew merged it at 14:27 and replied in Discord.
  ![Discord approval to merge](screenshots/discord-approval_21-Dec_1402-1427/23-discord-approval-to-merge.png)
  ![PR #10 with the SonarQube comment](screenshots/discord-approval_21-Dec_1402-1427/24-github-pr10-merged-by-crew.png)
  ![Actions on PR #10](screenshots/discord-approval_21-Dec_1402-1427/25-github-actions-pr10.png)

## 5. Demo video (10)

[Watch it on YouTube](https://youtu.be/QjWPg_qqIbY): 2:45, narrated, with captions.

| Time | What it shows |
|---|---|
| 0:00 | The problem, and the crew in 35 seconds |
| 0:35 | The five six-hour runs: three evenings, two overnights |
| 0:52 | One real flag on a real app: Omega passes the work on (1:18), Tirion makes the change (1:26), SonarQube checks it (1:35), the crew merges it (1:40) |
| 1:43 | Run 3: SonarQube says no, and what we changed afterwards |
| 2:06 | Pull the plug: three live kills on the real app (2:14), then all nine steps in a separate offline test (2:19) |
| 2:25 | The morning report in Discord |
| 2:30 | The other real app, then the results of all five runs |
