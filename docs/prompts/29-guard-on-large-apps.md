# The behaviour guard cannot start on an app with hundreds of test files

A rehearsal of the crew on a larger app (263 unit test files) on Windows showed this from `behaviourGuard` in
`src/git-workspace.mjs`:

    {"ok":false,"ran":263,"output":"spawn ENAMETOOLONG","problems":["behaviour guard: main's own tests fail on this change. ..."]}

Every test file is passed by its absolute path, so the command line is longer than Windows allows (about 32,000
characters). No test ran, yet the crew says that main's tests failed and would send Tirion to fix a change that is fine.

1. The guard already runs with the worktree (`dir`) as its working directory. Pass the test files relative to `dir`, with
   forward slashes, in the same order as now. The files, the skipped tests, the environment and the clean-up stay the same.
2. When the guard's process could not be started at all (a spawn error such as `ENAMETOOLONG`, `E2BIG` or `ENOENT`, where
   no test ran), it must still return `ok: false`, so nothing is published without the guard, but the problem must say
   `behaviour guard could not run: <the error>`, and not that main's tests fail. A test run that starts and fails, or that
   runs out of time, reads as it does now. This is how Node 24 on
   Windows reports each case from `promisify(execFile)`, measured for you, so you do not need to try it:

      enoent: code="ENOENT" syscall="spawn nonexistent-prog-xyz" errno=-4058 killed=undefined signal=undefined
      toolong: code="ENAMETOOLONG" syscall="spawn" errno=-4064 killed=undefined signal=undefined
      exit1: code=1 syscall=undefined errno=undefined killed=false signal=null
      timeout: code=null syscall=undefined errno=undefined killed=true signal=SIGTERM
      maxbuf: code="ERR_CHILD_PROCESS_STDIO_MAXBUFFER" syscall=undefined errno=undefined killed=undefined signal=undefined
      badcwd: code="ENOENT" syscall="spawn C:\\Program Files\\nodejs\\node.exe" errno=-4058 killed=undefined signal=undefined

   `exit1`, `timeout` and `maxbuf` did start. An injected `run` in the tests may throw errors without these fields.
3. Do not weaken the guard in any other way.

Add tests next to the existing guard tests: the arguments are relative, with an injected `run`; a real run over a
worktree with 300 small test files in nested folders passes and still catches one that fails; the spawn error text; a
normal failure keeps today's text. Keep the added tests under 15 seconds in total. Run
`node --test test/git-workspace.test.mjs` and any other test file that covers the guard. Do not run npm or git yourself, do
not touch `.env*`, and change nothing outside `src/git-workspace.mjs` and `test/`.
Nobody can approve anything during this run: no inline code (`node -e`, `--eval`), no command substitution, no piping code into an
interpreter. Read files with your file tools.
