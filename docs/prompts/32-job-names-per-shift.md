# A cleanup job must not reuse the branch of an earlier night

On a second shift on the same repository, the SonarQube janitor named a job `sonar-index`, as it had the night before. That
branch, `night-shift/sonar-index`, still existed on GitHub from the merged pull request, so `git push` was refused, and
another job found its branch already checked out in the earlier shift's worktree. Both jobs failed for no good reason.

1. In `src/janitor-plan.mjs`, give `planJanitorJobs` an optional third parameter `tag` (a string, default empty). A **new**
   job's name is then `sonar-<file stem>-<tag>`, and `sonar-<file stem>-<tag>-2` and so on when two files share a stem.
   Without a tag, names stay exactly as they are. A file that already has a job in `jobs` keeps that job's name, whatever
   the tag is, so a shift that is restarted goes on with the same names. `janitorJobName(file)` stays as it is.
2. Export `shiftTag(startedAt)` from the same file: `MMDD-HHmm` in UTC of that ISO time, such as `1223-0248` for
   `2026-12-23T02:48:05.210Z`; an empty string when the time is missing or not valid.
3. In `src/shift.mjs`, `planJanitor` passes `shiftTag(state.startedAt)`.
4. Update the comments of these functions.

Tests: in `test/janitor-plan.test.mjs`, for the tag, two files with the same stem, a failed job without a tag that keeps its
name, no tag, and `shiftTag` with a valid, a missing and an invalid time. In the existing shift tests, expect the tagged names where
the janitor's jobs are named; do not loosen any other check.

Run only the test files you changed, with `node --test <file>`. No inline code (`node -e`, `--eval`), no command
substitution, no npm, no git. Do not touch `.env*`. Do not edit any other source file.
