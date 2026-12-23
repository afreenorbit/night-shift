# A crash in the middle of a repair round

The previous task (`docs/prompts/33-cleanups-get-the-same-checks.md`) is in the working tree and not committed yet; keep it. This one has three parts.

## 1. Finish two tests of the previous task

- `test/crew-deps.test.mjs`, "main's own test failing on a cleanup stops the janitor job before anything is pushed": the last lines read
  `runTirion` calls from `fake.calls`, but overridden functions are not recorded there. Record the tasks in the test's own `runTirion`.
- `test/shift.test.mjs`, "with no flag due, the SonarQube janitor fixes main's issues file by file, and flags go first": a job whose issue stays open now gets two
  repair rounds first, so its reason ends with ` after 2 SonarQube fix rounds`. Update only what that changes.

## 2. A crash during a repair round must not ship half a repair

`publish` in `src/flag-workflow.mjs` and `src/janitor-workflow.mjs` is one Omega step. When the crew is killed inside a repair round, the step starts again:
`fixRounds` is 0 again, and the first `pushBranch` commits whatever the cut-off repair left in the worktree, without the local checks and without `repairBase`.

- Add `resumePublished({ dir, flag, remote = "origin", run })` to `src/git-workspace.mjs`. It fetches, then answers `{ published: false, repairs: 0, discarded: [] }` and changes nothing
  when `<remote>/<branch>` does not exist (fetch with prune is not needed: ask `ls-remote --heads`). When it exists, the change was pushed before the stop:
  - every uncommitted change in the worktree belongs to a repair that never passed its checks. Discard it with `clearStaleIndexLock`, `git reset --hard <the pushed commit>` and
    `git clean -fd` (not `-x`), and name the files in `discarded`. Reset to the pushed commit also when HEAD is ahead of it (killed between commit and push).
  - `repairs` is the number of commits in `<remote>/main..<pushed commit>` whose subject ends in `(round <n>)`.
  - answer `{ published: true, sha, repairs, discarded }`.
- Add it to `createCrewDeps` in `src/crew-deps.mjs`, and to the fake deps in `test/helpers/fake-crew.mjs` (not published by default).
- In both `publish` functions, before the first push: call `deps.resumePublished` when it exists. When it answers `published`, set `fixRounds` to `repairs`, take its `sha`
  instead of pushing, and log through `say("Supervisor", ...)`: `restarted during publishing: <branch> was already pushed at <short sha>, <n> repair round(s) used` plus, when something was discarded,
  `; dropped the unfinished repair in <files>`. Then go on as after a push: the checks of that commit are read again. Otherwise push as now.
  A failure of `resumePublished` must stop the job with its reason, not be ignored.
- A flag or job branch left on GitHub by an EARLIER attempt or shift must not be mistaken for this one: when the pushed commit is not an ancestor of, or equal to, the worktree's HEAD, answer `published: false`.

Tests: with real temporary git repositories in `test/git-workspace.test.mjs` (not pushed; pushed and clean; pushed with half a repair in a tracked and a new file; committed but not pushed repair; a branch of an
earlier attempt), and in both workflow test files one restart inside a repair round that does not lose count of the rounds and does not push the unfinished files.

## 3. The morning report asks for a person when main is red

In `src/morning-report.mjs`, when the last known gate on main is `failed`, the "Needs you" bullet starts with `fix the failing SonarQube gate on main (<metrics>)`, before the other
points, and `needsHuman` is true. Use the metrics in `state.mainGate.metrics`, and leave out the brackets when there are none. Check that `src/report-pack.mjs` and `src/discord.mjs` do not say "nothing" needs a person then. Add a test.

Run only the test files you changed, each with a plain `node --test <file>`. No inline code (`node -e`, `--eval`), no pipes, no command substitution, no npm, no git, no other commands. Do not touch `.env*` or anything under `docs/`.
