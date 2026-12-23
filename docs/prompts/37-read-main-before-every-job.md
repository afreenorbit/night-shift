# Read SonarQube's gate on main before every job, not only every 10 minutes

On a live shift on 23 December, SonarQube failed `main` at 17:26. The supervisor reads that gate only in its check, at most every 10 minutes and never between two jobs that follow each other quickly, so it merged two more
changes before it noticed at 17:39.

In `src/shift.mjs`:

1. In the main loop, before a queued flag or janitor job starts (`runFlag` or `runJob` with `resume: false`), read `deps.readMainGate()` again, unless the check just before it in the same turn of the loop has read it.
2. Share one internal helper with `check()` for what follows a reading: it sets `state.mainGate` and `gateBlocked`, and when the gate turns red it writes the same log line and posts the same Discord card as now, once, not again while it stays red.
   What `check()` logs and saves stays exactly as it is.
3. When this reading is `failed`, save the state and start nothing: the job stays queued, and the loop waits for the next check as it does now. When it is not `failed`, start the job.
4. When reading throws, log one line and go on with the last known gate. It must never end the shift.
5. This reading is not a check: do not add it to `state.checks`.

Tests in `test/shift.test.mjs`, in the style of the ones there: the gate turns red after the first job merged, before the next check is due: the second job is not started, stays queued, and the Discord card is posted once; the gate passes
again at a later check and the job then runs; a reading that throws does not stop the job. Do not change existing tests unless one counts calls of `readMainGate`.

You may run only plain `node --test test/shift.test.mjs`. No other flags (no name pattern, no reporter), no inline code (`node -e`, `--eval`), no pipes or redirections, no command substitution, no npm, no git, no other commands: any other
command ends the session. Do not touch `.env*` or anything under `docs/`.
