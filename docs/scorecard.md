# Night Shift against the scorecard

Every claim links to evidence in this repository, on GitHub or on SonarQube Cloud. Seeded issues are marked as
seeded. Where something is not done yet, it says so.

## Stage 01: the basics

| Requirement | Evidence | Status |
|---|---|---|
| Public repo | [github.com/afreenorbit/night-shift](https://github.com/afreenorbit/night-shift), created 20 Dec 2026, during the hackathon | done |
| SonarQube quality gate passing | [SonarQube Cloud, main](https://sonarcloud.io/summary/new_code?id=afreenorbit_night-shift); ![main gate](screenshots/09-sonar-main-after-overnight.png) | done, checked after every push |
| Agents running on Omega | `@future-agi/omega-core` 1.8.0: one checkpointed workflow per flag ([src/flag-workflow.mjs](../src/flag-workflow.mjs)), a supervisor ([src/shift.mjs](../src/shift.mjs)) | done |
| A 6-hour run log | Overnight `night-20261221`: 6 h window but the laptop slept from 08:08 to 10:00, so 5.9 h active ([log](../runs/night-20261221/shift-log.md), disclosed in the README). Tonight's run, 21 Dec 17:00 to 23:00, is the uninterrupted one | **tonight** |
| Pull-the-plug test | Real hard kill of the crew mid-flag ([plug-20261221](../runs/plug-20261221/shift-log.md)), and `npm run plug-test -- --every-step` (all 9 step boundaries pass) | done |
| Working demo video | | not yet |
| Feedback form | | not yet |

## 1. Tirion and SonarQube (25)

- **Tirion built the crew.** Every module came from a prompt in [docs/prompts](prompts/), and every Tirion session is
  listed, including the ones that stopped, in [docs/tirion-sessions.md](tirion-sessions.md). Hand changes are listed
  there too.
- **Tirion writes every change the crew makes overnight.** Each flag change is a Tirion worker session whose id is in
  the pull request and the squash commit ([PR #9](https://github.com/afreenorbit/night-shift/pull/9)).
- **SonarQube issues found and fixed where you can see it:**
  - *Seeded:* a numeric `sort()` hidden behind a flag on main. When the crew retired the flag, SonarQube raised S2871
    (critical) on the pull request, failed the gate, and the crew sent it back to Tirion, which fixed it. Merged only
    after the gate passed. ![PR 9](screenshots/13-github-pr9-sonar-rejected-then-fixed.png)
    ![issue fixed](screenshots/17-sonar-pr9-issue-fixed.png) The seeding is documented in
    [docs/seeded-sonar-issues.md](seeded-sonar-issues.md).
  - *Not seeded:* SonarQube raised three S8786 issues (regexes that can backtrack super-linearly) on the crew's own new
    code at 8fdff6c. Tirion fixed them with tests in 1150c26
    ([prompt](prompts/15-sonar-findings-in-crew-code.md)).
- **The gate passes on real code:** the crew (about 4,700 lines with tests) and the storefront it maintains,
  with 200+ tests and new-code coverage above 90%.

## 2. Omega (25)

- **Roles that hand work to each other:** Scout (brief), Tirion (worker), Checks, SonarQube, Gatekeeper, Merger,
  Reviewer, Supervisor. Each step is an Omega node and each hand-off is in the flag's `events.jsonl`.
  ![timeline](screenshots/15-timeline-overnight-shift.png)
- **Progress saved, nothing finished repeated:** a real hard kill resumed after step `build` in the same pull request
  ([plug-20261221](../runs/plug-20261221/shift-log.md), ![terminal](screenshots/12-terminal-pull-the-plug.png)).
  The offline matrix kills at all 9 step boundaries. Its first run found a real bug: a kill inside `git add` left a
  git lock behind. That is now fixed ([docs/merge-guards.md](merge-guards.md)).
- **A long unattended run with a readable log:** each line is timestamped and names its role, and the morning report
  separates active time from pauses ([night-20261221](../runs/night-20261221/shift-log.md)). Tonight's 6-hour run:
  **after 23:00**.

## 3. The two tools together (20): Best

Omega hands every change to Tirion, and nothing merges until SonarQube passes:

- SonarQube findings and GitHub Actions failures go back to Tirion for at most 2 fix rounds, then the crew checks
  again ([src/flag-workflow.mjs](../src/flag-workflow.mjs)).
- The crew fails closed: no analysis of the exact commit, a gate or issues it cannot read, or a main that moved
  since the checks all hold the merge.
- When no flag is due, the SonarQube janitor fixes open issues on main through the same gate.
- The pull request, the squash commit and the run record link every finding, fix, check and decision.

## 4. Would a real team leave this running? (20)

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
  ([README](../README.md#the-morning-report-five-ways)). Last night's pack is regenerated from its run record.
  ![dashboard](screenshots/20-report-dashboard.png) ![comic](screenshots/22-report-comic.png)
  ![digest](screenshots/21-report-email-digest.png) Tonight's arrives in Discord at 23:00.
- **Approval to merge, through Discord:** on 21 Dec at 14:02 the crew asked for approval of `returns_window_60d`.
  A ✅ was seen at 14:17, Tirion retired the flag, and the crew opened
  [PR #10](https://github.com/afreenorbit/night-shift/pull/10). Actions and the SonarQube gate passed (0 new issues,
  100% coverage on new code), and the crew merged it at 14:27 and replied in Discord.
  ![Discord approval to merge](screenshots/23-discord-approval-to-merge.png)
  ![PR #10 with the SonarQube comment](screenshots/24-github-pr10-merged-by-crew.png)
  ![Actions on PR #10](screenshots/25-github-actions-pr10.png)

## 5. Demo video (10)

Not recorded yet. Plan: [submission/demo-script.md](submission/demo-script.md).
