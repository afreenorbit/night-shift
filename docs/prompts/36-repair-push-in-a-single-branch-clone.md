# The second push of a branch is refused in a clone that has only main

On a live shift on 23 December the crew worked in a clone made with `--single-branch`: `remote.origin.fetch` is `+refs/heads/main:refs/remotes/origin/main`. Git then keeps no
`refs/remotes/origin/night-shift/<name>`, so `git push --force-with-lease origin <branch>` worked for the new branch, but the push of a repair to the existing branch was refused with `(stale info)`,
and the flag failed although its repair was right. The same would happen in `refreshBranch`.

In `src/git-workspace.mjs`:

1. Add one internal helper that pushes HEAD of `dir` to `refs/heads/<branch>` and does not depend on a remote-tracking ref:
   - read the branch's commit on the remote with `git ls-remote --heads <remote> refs/heads/<branch>` (share the code with `resumePublished`);
   - when it already is HEAD, there is nothing to push;
   - when the caller gives `expected` (the commit it last pushed) and the remote holds another commit, or no commit, throw an `Error` with `code = "BRANCH_MOVED"` that names the branch and both short commits: somebody else changed the branch, so
     nothing is overwritten;
   - otherwise push with an explicit lease: `--force-with-lease=refs/heads/<branch>:<the commit ls-remote gave, or empty when there is none>` and the refspec `HEAD:refs/heads/<branch>`.
2. `commitAndPush` uses it, with `expected: repairBase` when `repairBase` is given. Its first push (no `repairBase`) may still replace a branch that an earlier attempt left behind, as now.
3. `refreshBranch` uses it when `push` is true, with `expected: sha`. When it runs again after a restart and the remote already is at HEAD, it succeeds without a push.
4. Update the comments.

In `src/flag-workflow.mjs` and `src/janitor-workflow.mjs`, treat `BRANCH_MOVED` in a repair round like `REPAIR_CHANGED_TESTS`: record it as the hold, log it and stop the job for a person.

Tests, with real temporary git repositories in the style of `test/git-workspace.test.mjs` and `test/guards.test.mjs`: in a clone made with `git clone --single-branch --branch main`, a first push, then a repair push, then `refreshBranch` all
work (check that this test would fail with the old push); a repair push when somebody else moved the branch throws `BRANCH_MOVED` and leaves the remote alone; a first push still replaces a leftover branch; `refreshBranch` again after its push. One workflow test for the hold.

You may run only plain `node --test <file>` for the files you changed. No other flags (no name pattern, no reporter), no inline code (`node -e`, `--eval`), no pipes or redirections, no command
substitution, no npm, no git, no other commands: any other command ends the session. Do not touch `.env*` or anything under `docs/`.
