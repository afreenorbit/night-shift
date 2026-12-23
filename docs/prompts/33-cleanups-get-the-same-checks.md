# Cleanup jobs get the same checks and repair rounds as flags

A feature-flag change has three protections that a SonarQube cleanup job (the "janitor") lacks: main's own tests run unedited on
the change (`behaviourGuard`), SonarQube findings go back to Tirion for up to two repair rounds, and a repair that changes tests is
held for a person. Give cleanup jobs all three. Flags must keep behaving exactly as they do now.

1. `src/git-workspace.mjs`, `behaviourGuard`: accept an optional `keep` string that replaces the words "Keep the <flag> behaviour
   that stays exactly as it is" at the start of that sentence of the problem text. Without it the text stays as it is.
2. `src/crew-deps.mjs`, `checkJanitorScope`: accept `job` as well. Run the scope check, then `behaviourGuard` with `flag: job`,
   no `legacyTests`, `repo: checkout`, `config`, `run` and `keep: "Keep the behaviour exactly as it is"`, and combine both results the way
   `checkScope` does just above. (No test title contains `(flag <job>)`, so nothing is skipped.)
3. `src/janitor-workflow.mjs`: pass `job` in every call of `deps.checkJanitorScope`. In `publish`:
   - Rename `MAX_CI_FIX_ROUNDS` to `MAX_FIX_ROUNDS` (still 2); GitHub Actions and SonarQube rounds share that limit, like a flag's.
   - When SonarQube answered but the result is not clean (gate failed, a targeted issue still open, or another issue on the pull
     request) and rounds are left, do a SonarQube repair round, then wait for the new commit's checks again. When no round is left,
     finish as failed with today's reason plus ` after <n> SonarQube fix rounds` in the flag workflow's wording. A `pending` gate and
     unreadable issues still finish at once, as now, without a repair round.
   - Log `SonarQube fix round <n> of 2: sending <k> issue(s) to Tirion` through `say("Supervisor", ..., { retry: true })`, where the
     issues are the remaining targeted ones and the other ones on the pull request.
   - The task is `sonarFixPrompt` for the same file, with those issues as `issues` where they are in `file`, and in `failures` the failed gate
     conditions in the flag workflow's wording and one line for each issue in another file. When no issue is left in `file`, pass the original `targeted`
     issues. Add the flag workflow's sentence "Repair round: leave the test directory unchanged. If tests must change, explain why for human review."
   - Use one inner function for both kinds of round, like `fixRound` in `src/flag-workflow.mjs`: Tirion, local checks, then `pushBranch`
     with `repairBase: sha`; on `REPAIR_CHANGED_TESTS` record `entry.fix.hold`, log it and finish as failed with that message. `entry.fix.kind`
     is `ci` or `sonar`. Also set `entry.issueRules` as the flag workflow does.
   - Commit message of a SonarQube round: `SonarQube janitor: fix SonarQube findings in <file> (round <n>)`.
   - Step summary: name the fix rounds when there were any. Remove the comment that says the janitor has no SonarQube fix rounds, and update the others.
4. If `src/morning-report.mjs` or `src/report-pack.mjs` lists a flag's SonarQube rejection and repair rounds, check whether a job with
   `publish.fixRounds > 0` is reported just as honestly, and add it when it is missing. Change nothing else in the reports.

Tests, in the existing test files and style: a cleanup rejected by SonarQube, repaired and merged; one still failing after two rounds and not merged; a repair that
changes tests is held; a targeted issue still open leads to a repair; main's own test failing on a cleanup stops it before
anything is pushed (use a real temporary git repository, as the existing guard tests do); flags unchanged. Adapt tests that expect the old behaviour, and do not loosen any other check.

Run only the test files you changed, with `node --test <file>`. No inline code (`node -e`, `--eval`), no command
substitution, no npm, no git. Do not touch `.env*` or anything under `docs/`.
