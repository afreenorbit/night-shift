# Submission form: answers to paste

Draft. Lines marked **TODO** are filled in after the shift `evening-20261221` ends (about 23:27 on 21 Dec 2026).
R = https://github.com/afreenorbit/night-shift

## Part 1: Project details

**Project title**
Graveyard Crew: the night shift that retires your stale feature flags

**Demo video**
TODO: YouTube or Loom link (3 minutes or less: Tirion building, the crew at work, the pull-the-plug test).

**GitHub repository**
https://github.com/afreenorbit/night-shift

**SonarQube Cloud project**
https://sonarcloud.io/summary/overall?id=afreenorbit_night-shift&branch=main

**Run log**
https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/shift-log.md
(6 hours unattended, 17:27 to 23:27 IST on 21 Dec 2026, one line per event with timestamps. The machine-readable
version is `shift-log.jsonl` in the same folder. An earlier overnight run: R/blob/main/runs/night-20261221/shift-log.md.)

**What chore do your agents take care of, and how do they work?**

Graveyard Crew retires feature flags overnight. Stale flags pile up in every codebase: dead branches, dead tests,
risky `if` statements nobody dares touch. A human approves a retirement (in `approvals.json` or with a ✅ in
Discord). While the team sleeps, the crew removes the flag, proves nothing broke, gets SonarQube's sign-off and
merges. In the morning it hands over an honest report.

The team is one checkpointed Omega workflow per flag (`src/flag-workflow.mjs`), run by a shift supervisor:

1. **Supervisor**: every 10 minutes reads the approvals on `origin/main` and the SonarQube gate on `main`. It queues
   approved flags and skips unapproved, overridden and control flags with the reason. A failing gate on `main` stops
   new work until it passes.
2. **Scout**: `git grep`s the flag and writes Tirion a brief: which files, which branch to keep, which legacy tests go.
3. **Tirion (builder)**: runs headless (`tirion --prompt ... --mode build --prompt-permission-mode fail-on-ask`) in
   a disposable git worktree on `night-shift/<flag>`, as an Omega subagent.
4. **Checks**: the diff stays inside the app, the flag name is gone, `npm test` passes, and a behaviour guard runs
   main's own tests against the new code, so Tirion cannot hide a regression by editing tests.
5. **SonarQube + Gatekeeper**: pushes, opens a pull request, waits for GitHub Actions and the SonarQube analysis of
   that exact commit, and reads the PR gate and issues. Anything open goes back to Tirion for up to two fix rounds.
6. **Merger**: squash-merges only when Actions and the gate both pass, re-read at merge time and pinned to the head
   sha. Risky changes (too large, sensitive paths, deletions) are held for a human. A stale branch is refreshed
   against the latest main and fully rechecked first.
7. **Reviewer**: writes each flag's notes for the morning report from the recorded results only.

Hand-offs are Omega steps: each one writes a checkpoint, and the next reads only the previous step's recorded result.

Pull the plug: every step boundary is checkpointed. Kill the process anywhere and run the same command again: the
flag resumes after its last finished step, finished work is never repeated, and no pull request or merge is
duplicated. This is tested at all nine boundaries (`npm run plug-test -- --every-step`), which found and fixed a
stale `index.lock` bug, and was done live in `plug-20261221` (R#sonarqube-says-no-the-plug-gets-pulled-plug-20261221).

**How far did you take Tirion, Omega and SonarQube?**

- **Tirion** built the project and does the work at night. Every line of crew code came from Tirion sessions driven
  by prompts in `docs/prompts/`, all logged with session ids, costs and failures in `docs/tirion-sessions.md`. At
  night, Tirion is the crew's only builder and fixer, always under `fail-on-ask`, never auto-approve.
- **SonarQube** is the gate, not a badge. Nothing reaches main without a passing PR gate on the pushed commit. Missing
  or stale analyses fail closed. Findings drive bounded Tirion fix rounds. When the crew's own report-pack code
  brought 5 issues onto main (gate failed), the crew stopped starting flags, and Tirion fixed them
  (sess_e6733e577a21923c, gate green again). A SonarQube janitor turns open issues on main into Tirion fix jobs.
  TODO: link tonight's `loyalty_tiers_v1` rejection and fix round, with screenshots 40 to 42.
- **Omega** runs the crew: checkpointed workflows with tool and agent steps, a durable tool journal, subagent
  supervision for Tirion, model fallbacks, and `onEvent` hooks used by the plug test to kill at each node boundary.
- **Together**: Discord approvals (✅ from listed approvers only), the morning report in five formats, a scorecard
  mapping every judging criterion to evidence: R/blob/main/docs/scorecard.md

Evidence links:
- Tonight's run: R/tree/main/runs/evening-20261221 (TODO: final numbers)
- Pull requests opened and merged by the crew tonight: R/pull/11, R/pull/12, R/pull/13 (TODO: #14, #15)
- A Discord ✅ approval to a merged PR: R/pull/10
- Pull-the-plug, live: R/tree/main/runs/plug-20261221. At every step: R/tree/main/runs/plug-every-step-20261221
- Merge guards, and the regression they would have caught in PR #4: R/blob/main/docs/merge-guards.md
- Tirion's session log: R/blob/main/docs/tirion-sessions.md
- Screenshots: R/tree/main/docs/screenshots

## Part 2: Best morning report

Graveyard Crew leaves the same report five ways, all generated from one run record, so they never disagree, and
each one says what went wrong before it says what went right:

- Discord: a handover card, then the details, then the comic, the voice note, the dashboard and the digest as files.
  TODO: screenshot of tonight's card.
- Email digest with a link to every change: TODO htmlpreview link for runs/evening-20261221/report/digest.html
- One-page dashboard: TODO htmlpreview link for runs/evening-20261221/report/dashboard.html
- Voice note read by the crew: TODO R/blob/main/runs/evening-20261221/report/voice-note.mp3
- Comic-strip recap: TODO R/blob/main/runs/evening-20261221/report/comic.png
- Markdown report: TODO R/blob/main/runs/evening-20261221/morning-report.md

An overnight one that admits a 1 h 52 min stall while the laptop slept, and Tirion sessions that ended early:
R/blob/main/runs/night-20261221/morning-report.md

## Part 3: Feedback

Use `docs/submission/feedback-draft.md`, and add:
- Tirion: under `fail-on-ask`, a session whose own check is blocked by the OS (PowerShell refusing `npm`) reports
  itself "incomplete" though the work is correct. It would help to tell "the agent failed" apart from "the verifying
  command could not run".
- Omega: `onEvent` at node boundaries made a kill-at-every-step test possible; a documented way to inject faults at
  boundaries would make that a first-class feature.

## Part 4: Social posts

TODO: X and LinkedIn links, tagging @SonarSource, @FutureAGI_ and @WeMakeDevs and saying it is for the Night Shift
hackathon. Drafts: `docs/submission/social-post.md`.
