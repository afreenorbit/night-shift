# The guard loses the failed test's name in a long output, and its new test is too slow

The uncommitted change in `src/git-workspace.mjs` and `test/external-guards.test.mjs` is yours, from the previous task
(`docs/prompts/29-guard-on-large-apps.md`), and it is right. Two things are left.

1. The new test with 300 files fails on its last assertion. In `behaviourGuard`, `failedTestNames` reads `output`, which
   `lastChars` has already cut to 4,000 characters, so a test that fails early in a long run is not named. Find the names in
   the whole text and keep `output` itself cut as it is now. At most 5 names, as now.
2. That test starts 300 processes twice and takes 68 seconds. Give it a `commands.guard` that runs in one process: a small
   runner file that the test writes into the worktree, which requires every file it is given in order, prints TAP
   (`ok 1 - name` or `not ok 1 - name`), and exits 1 when one failed. Keep 300 files in nested folders with long names, and
   assert that the absolute paths together would be longer than 32,767 characters and the relative ones shorter. Put the
   failing one early, so that its name is far from the end of the output. The test should take under 10 seconds.

Run only `node --test test/external-guards.test.mjs`. No inline code (`node -e`, `--eval`), no command substitution, no npm,
no git. Do not touch `.env*`, and change nothing outside `src/git-workspace.mjs` and `test/external-guards.test.mjs`.
