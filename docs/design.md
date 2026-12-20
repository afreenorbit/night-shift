# Night Shift v2: design

This is the brief that Tirion builds from. Each section below becomes one or more `tirion --prompt` tasks.

## The chore

Product owners approve feature-flag retirements during the day. Each approval leaves dead code behind. Overnight, Night Shift removes that code from the `sample-app/` storefront, has Tirion write the change, and lets SonarQube decide whether it reaches `main`. In the morning, the team reads a short report about what merged, what got stuck and why.

## Repository layout

```
sample-app/            small Node storefront with feature flags (the code the agents change)
  src/flags.mjs        isEnabled(name, context) reads flag state
  src/*.mjs            checkout, pricing, search, shipping, notifications, recommendations
  test/*.test.mjs      behaviour tests that must keep passing
  flags/approvals.json flag states per environment plus when each retirement is approved
src/                   the Night Shift crew (Omega workflows, Tirion worker, Sonar gatekeeper)
runs/<shift-id>/       logs, checkpoints and the morning report (the six-hour logs are committed)
```

## Flags in `sample-app/flags/approvals.json`

Each flag has environment states, override counts, and `approvedAfterMinutes`, which says how many minutes after the shift starts its retirement approval arrives. Approvals are spread across the six hours, so work keeps arriving. The set includes:

- simple, single-file removals (flag always on, keep the on branch)
- a flag that is always off (keep the else branch)
- a flag used in two modules
- a negated check (`!isEnabled(...)`)
- a flag still under segment overrides (must be skipped, never touched)
- a `guildgate_` control flag (always excluded)
- a flag never approved (skipped)

## Crew (Omega)

One Omega workflow handles one flag. It is checkpointed under `runs/<shift>/flags/<flag>/` and resumed with `runner.resume`.

1. **Scout** (agent step): gets the flag, its kept value, and `git grep` hits, and writes the brief for Tirion.
2. **Builder** (Tirion worker through `SubagentSupervisor` + `CommandSubagentRunner`, with a `FileSubagentSessionStore`). It runs `tirion --prompt <brief> --mode build --access workspace` inside a disposable git worktree on branch `night-shift/<flag>`.
3. **Local checks** (tool step): the diff may touch only `sample-app/`, the flag name must be gone from the source, and `node --test sample-app/test/*.test.mjs` must pass. On a failure, Tirion gets one retry, with the failure output.
4. **Gatekeeper** (tool step plus agent step): commits, pushes the branch, and waits for the GitHub Actions run. Then it reads the SonarQube Cloud gate for that branch (`api/qualitygates/project_status?branch=`) and its open issues (`api/issues/search?branch=&resolved=false`). A failing gate goes back to Tirion with the issue list, up to two fix rounds.
5. **Merger** (tool step): only after the gate passes, it rebases on `origin/main`, runs the tests again and pushes with a fast-forward to `main`. Nothing else in the crew writes to `main`.
6. **Reviewer** (agent step): writes the flag's lines for the morning report from the recorded results only.

## Shift supervisor

`npm run shift -- --shift <id> [--hours 6] [--interval-minutes 10]`

- Every interval, an Omega maintenance check reads approvals and the `main` gate. Newly approved flags are queued.
- The supervisor runs the flag workflow for each queued flag, one at a time.
- `runs/<id>/shift.json` records each flag's state (queued, running, merged, blocked, skipped) after every change, written atomically.
- Restart is the same command. Merged and blocked flags are never redone. A running flag resumes from its Omega checkpoint, and a Tirion session that was cut off is restarted.
- `runs/<id>/shift-log.jsonl` (machine) and `runs/<id>/shift-log.md` (`HH:MM role  message`) are appended as things happen, including "process stopped" and "resumed from step N".
- `runs/<id>/morning-report.md` is rewritten after every flag and at the end of the shift.

## Morning report

Short, honest, readable at 07:00:

- Headline: how many flags merged, how many are blocked, and the `main` gate.
- A table per flag: outcome, link to the commit on `main`, SonarQube branch gate, Tirion rounds.
- "What went wrong": every failed test run, failed gate, retry and restart, in plain words.
- "Needs a human": blocked flags with the reason and the branch to look at.
- Hours on shift, checks run, and the run log path.

## CI

`.github/workflows/quality.yml` runs tests and the SonarQube scan on `main` and on `night-shift/**` branches, and waits for the gate.

## Safety

- Only `sample-app/` is ever changed by the crew; anything else fails the scope check.
- Keys come from the environment only. Logs never contain them.
- One supervisor per shift directory (lock file).
