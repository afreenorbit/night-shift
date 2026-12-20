Read docs/design.md and all of src/ and test/ first. The building blocks exist: src/flag-plan.mjs, src/sonar.mjs, src/git-workspace.mjs, src/tirion-worker.mjs, src/run-checkpointed.mjs, src/run-directory.mjs. Now build the crew, the shift supervisor and the morning report. ES modules, node:test tests, no new dependencies. Everything with side effects is injected so tests run offline with fakes (scriptedModel from `@future-agi/omega-core/testing`, fake tirion/git/sonar functions).

## 1. `src/flag-workflow.mjs` — one Omega workflow per flag

`runFlagWorkflow({ directory, flag, keep, model, deps, resume })`, checkpointed with `runCheckpointed` in `directory` (so a killed process resumes at the next unfinished step and finished tool steps are never repeated — tools are journaled). `deps` = { openWorkspace, checkScope, runTests, commitAndPush, waitForBranchAnalysis, readBranchGate, readBranchIssues, mergeToMain, closeWorkspace, runTirion, cleanupPrompt, grepFlag } so tests can fake them.

Agents (Omega agentStep, model from `model`):
- **Scout**: given the flag, kept value and `git grep -n <flag> -- sample-app` hits, writes a short brief: which files, which branch of each check survives, what tests are legacy. Facts only.
- **Gatekeeper**: given the SonarQube branch gate and issues, says in two sentences whether the change may be merged and, if not, what Tirion must fix. It never decides alone: the merge tool checks the gate status itself.
- **Reviewer**: two or three plain sentences for the morning report, from the recorded results only; mention failures honestly.

Tool steps, in order:
1. `scan` — grep hits for the flag.
2. `scout` (agent).
3. `workspace` — openWorkspace (worktree at `<directory>/work`).
4. `build` — the Tirion loop: runTirion with cleanupPrompt (include the Scout brief), then checkScope and runTests; if either fails, run Tirion again once with the failures. Result: `{ status: "ready"|"failed", rounds, tirionSessions: [ids], problems }`.
5. `publish` — when ready: commitAndPush, then waitForBranchAnalysis (timeout 25 min), readBranchGate and readBranchIssues for the changed files. If the gate failed or has issues, give Tirion the issues (cleanupPrompt with sonarIssues), re-check scope/tests, push again and re-read; at most 2 fix rounds. Result: `{ status: "passed"|"failed"|"timed_out", branch, sha, gate, issues, fixRounds }`.
6. `gatekeeper` (agent).
7. `merge` — only when publish.status === "passed" AND gate.status === "passed": mergeToMain. Otherwise `{ status: "held", reason }`. Nothing else may push to main.
8. `reviewer` (agent).
9. `result` — assemble `{ flag, keep, outcome: "merged"|"blocked"|"failed", build, publish, merge, notes: <reviewer text>, gatekeeper: <text> }`; closeWorkspace when merged.

Each step must record what it did (counts, ids, sha, durations) in its output; the supervisor reads them for the log.

## 2. `src/shift.mjs` — the shift supervisor

`runShift({ root, shiftId, hours = 6, intervalMinutes = 10, now, sleep, deps, model, log })`:
- Shift directory `runs/<shiftId>/` (use run-directory.mjs rules). A lock file `shift.lock` holding the pid; refuse to start if the pid is alive, take over if it is dead.
- `shift.json` (written atomically: tmp file + rename) holds `{ shiftId, startedAt, hours, checks, restarts: [{at, resumedFlag, resumedStep}], flags: { <name>: { state: queued|running|merged|blocked|failed|skipped, approvedAfterMinutes, startedAt, finishedAt, result } } }`. `startedAt` is set once; a restart keeps it, so the six-hour clock and approval times are measured from the first start.
- On restart: increment restarts, log "process stopped earlier; resuming" with the flag that was running and the last finished Omega step (read from that flag's events.jsonl / checkpoint). Resume that flag with `resume: true`. Merged/blocked/failed flags are never redone.
- Every interval: an Omega maintenance check (a small Omega workflow with a tool step) reads `sample-app/flags/approvals.json` from `origin/main` (git show) and the main gate (readMainGate); planFlags with minutesSinceStart; queue newly due flags; record skipped ones once. If the main gate is failed, log it and do not start new flags. Then run queued flags one at a time with runFlagWorkflow in `runs/<shiftId>/flags/<flag>/`.
- Stop when `hours` have passed since startedAt (finish the flag in progress first, then a final check), write the final morning report, release the lock.
- Logging through `log(role, message, data)`: append JSON lines to `shift-log.jsonl` (`{at, role, message, ...data}`) and human lines to `shift-log.md` like `` `21:14` **Tirion** removed `rounding_v2` in 2 files (round 1, sess_ab12) ``. Roles: Supervisor, Scout, Tirion, Checks, SonarQube, Gatekeeper, Merger, Reviewer. Log every step of every flag as it finishes, every check (even "nothing new"), every wait for SonarQube, failures, retries and restarts. Local time for the markdown; ISO UTC in JSON.

## 3. `src/morning-report.mjs`

`writeMorningReport(shiftDir)` reads shift.json and writes `morning-report.md`: headline (merged / blocked / failed / skipped counts, main gate), hours on shift, checks run, restarts; a table per flag (outcome, commit on main as a GitHub link `https://github.com/afreenorbit/night-shift/commit/<sha>`, SonarQube branch gate, Tirion rounds, SonarQube fix rounds); "What went wrong" listing every failed test run, failed gate, retry, timeout and restart in plain words (write "Nothing went wrong" only if that is true); "Needs a human" for blocked/failed flags with reason and branch; reviewer notes. Short, honest, a little fun (e.g. a one-line sign-off from the night crew), no invented facts. Call it after every flag and at the end.

## 4. CLI

Replace src/cli.mjs: `npm run shift -- --shift <id> [--hours 6] [--interval-minutes 10]`. Same command resumes. Model: `createProviderFromModel(process.env.OMEGA_MODEL ?? "anthropic:claude-haiku-5-5")` from omega-core. Tirion binary from TIRION_BIN, model from TIRION_MODEL (default `claude-opus-5-5`). SONAR_PROJECT_KEY required. Print the shift-log.md lines to stdout as they are written. SIGINT/SIGTERM: log "stop requested", exit without cleanup (the next start resumes).

Remove the old single-fixture workflow (src/night-shift.mjs, src/prepare-patch.mjs and their tests) once nothing uses them. Keep src/run-checkpointed.mjs and its recovery tests, adapting them to the new workflow: a test must kill a real child process running a flag workflow (with fake deps that wait) mid-way, restart it, and assert the finished steps ran exactly once.

Finish with `npm test` green.

The Tirion worker runs with `--prompt-permission-mode fail-on-ask`, so `cleanupPrompt` must tell Tirion: no inline code (`node -e`, `$(...)`, piping code to an interpreter); only file tools, `node --test sample-app/test/*.test.mjs` and plain `git` commands.

Working rules for you in this session: nobody can approve commands. Do not run inline code (`node -e`, `--eval`, `$(...)`, piping code into an interpreter); read files with your file tools and run only plain commands such as `npm test`, `node --test <files>`, `git status`, `git diff`. For an experiment, write a file under a temp folder and run `node <file>`.
