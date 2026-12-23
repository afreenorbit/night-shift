# A stop in the middle of `git worktree add` leaves a folder the crew must not reuse

On a live shift the crew was stopped while git was still making a worktree. After the restart `openWorkspace` in
`src/git-workspace.mjs` found the folder registered and reused it, although its files and index were not complete. The
scope check then reported all 1,871 files of the app as changed, Tirion had to run a second time, the morning report
listed every file name (17 Discord messages), and the folder could not be removed at the end.

Facts, checked by experiment: while `git worktree add` runs, git keeps the worktree locked with the reason `initializing`,
and removes that lock only when the checkout is complete. `git worktree list --porcelain` then prints the line
`locked initializing` in that worktree's block (blocks are separated by an empty line; other lines are `worktree <path>`,
`HEAD <sha>`, `branch refs/heads/<name>`). `git worktree remove --force` refuses a locked worktree; with
`--force --force` it removes it.

1. `openWorkspace`: when the registered worktree at `dir` is locked with the reason `initializing`, it was never finished
   and holds no work, so remove it (`worktree remove --force --force`, and delete the folder if anything is left of it),
   then create it again as for a new one. Return `{ dir, branch, reused: false, rebuilt: true }` then. A worktree that is
   locked for any other reason, or not locked, is treated as today. The other returned objects stay exactly as they are.
2. The scope problems name every file. In `checkJanitorScope` and `checkScope`, name at most 10 files and then
   ` and <n> more` (`a.js, b.js and 1861 more`); lists of 10 or fewer stay exactly as they are. `changedFiles` stays complete.
3. In `src/morning-report.mjs`, cut every line of "What went wrong" to 600 characters with the existing `oneLine`, so no
   single problem can flood the report.
4. `openWorkspaceStep` in `src/crew-kit.mjs` passes `rebuilt: true` on when it is set, and leaves the key out when not.
   Where the crew logs `reopened worktree on ...`, log `rebuilt the half-made worktree on <branch>: the last run stopped
   while git was creating it` in the rebuilt case.

Tests, in the files that already test these functions: a worktree made with `git worktree add` in a temporary repository and
then locked with `git worktree lock --reason initializing`, with some of its files deleted, is rebuilt complete and
unlocked, on the right branch; one locked with another reason is reused with its uncommitted change; the file lists at 10
and at 11 files; the report cuts a very long problem.

Run only the test files you changed, with `node --test <file>`. No inline code (`node -e`, `--eval`), no command
substitution, no npm, and no git except inside the tests. Do not touch `.env*`. Do not edit any other source file.
