# Pull the plug in the middle of a repair

The previous task (`docs/prompts/34-crash-during-a-repair.md`) is in the working tree and not committed yet; keep it.

## 1. Its remaining tests

- `test/flag-workflow.test.mjs` ("a clean flag goes from scan to merge, with each step recorded") and `test/janitor-workflow.test.mjs` ("a janitor job fixes one file's issues …"): the expected
  calls now contain `resumePublished` just before `commitAndPush`.
- In both files: one test where `resumePublished` answers `{ published: true, sha, repairs: 1, discarded: ["…"] }`: nothing is pushed first, the log line names the round and the dropped file, only one more
  repair round is allowed, and the job is not merged when that one fails too. One test where it throws: the job stops with the reason and nothing is pushed.
- `test/morning-report.test.mjs`: main's gate is `failed` with one metric: "Needs you" starts with fixing it, `needsHuman` is true, and the report's "Needs a human" section lists it. In
  `test/report-pack.test.mjs`: the facts and the voice note name it.

## 2. `scripts/plug-test.mjs --during-repair`

Today the test kills the crew after one of the nine steps. Add a mode that kills it inside the `publish` step, during a repair round, with the same stand-ins (no keys, no network, real git, real Omega checkpoints, a real killed process):

- SonarQube's stand-in rejects the first pull request analysis with one issue and accepts the next commit.
- In the repair round, Tirion's stand-in first writes half a change (a marker comment `half a repair` in a tracked source file, and one new file in the app's source folder), then waits. The test sees both files and kills the crew
  process tree, as the other kills do.
- Start the crew again. Now Tirion's stand-in writes the whole repair.
- Check and print, in the style of the existing checks: the crew was killed while the repair was unfinished; after the restart the log names the dropped files; no commit that reached the remote contains the marker or the new file (look at every
  commit of the branch and of main); the repair round ran again; the flag was merged exactly once; steps finished before the kill did not run again.
- `node scripts/plug-test.mjs --during-repair` exits with 0 only when every check passes. The default mode and `--every-step` behave as before. Update the script's header comment and its usage text.
- Add a test to the existing plug test file only for pure functions you add; do not run the whole mode from the test suite.

You may run only plain `node --test <file>` for the files you changed and `node scripts/plug-test.mjs --during-repair`. No other flags on `node --test` (no name pattern, no reporter), no inline code (`node -e`, `--eval`), no pipes or redirections, no command
substitution, no npm, no git, no other commands: any other command ends the session. Do not touch `.env*` or anything under `docs/`.
