# Night Shift: feature-flag cleanup overnight

Product owners approve feature-flag retirements during the day, and every approval leaves dead code behind: the `if (isEnabled(...))` checks, the branch nobody takes any more, the tests for it. Nobody wants to spend a sprint on that. Night Shift does it overnight. While the team sleeps, it removes retired flags from the `sample-app/` storefront, has Tirion write each change, and lets SonarQube decide whether the change reaches `main`. At 07:00 the team reads a short report: what merged, what got stuck and why.

## The crew

Each approved flag runs through one checkpointed [Omega](https://www.npmjs.com/package/@future-agi/omega-core) workflow (`src/flag-workflow.mjs`), one flag at a time, under the shift supervisor (`src/shift.mjs`).

| Role | Omega piece | What it does |
|---|---|---|
| Supervisor | maintenance workflow (tool step) + shift loop | Every interval, reads `sample-app/flags/approvals.json` from `origin/main` and the SonarQube gate on `main`, queues newly approved flags, skips flags with overrides, unapproved flags and `guildgate_` control flags, and keeps `shift.json` and the logs. |
| Scout | tool step `scan` + agent step `scout` | `git grep`s the flag in `sample-app/src` and `sample-app/test` and writes the brief for Tirion: which branch to keep. |
| Tirion (Builder) | tool step `build`, worker via `SubagentSupervisor` + `CommandSubagentRunner` + `FileSubagentSessionStore` | Runs `tirion --prompt <brief> --mode build --access workspace` in a disposable git worktree on `night-shift/<flag>`. A session cut off by a restart is started again. |
| Checks | inside `build` | The diff may only touch `sample-app/`, the flag name must be gone, and `node --test sample-app/test/*.test.mjs` must pass. On a failure Tirion gets one retry with the output. |
| SonarQube + Gatekeeper | tool step `publish` + agent step `gatekeeper` | Commits, pushes the branch, waits up to 25 minutes for the SonarQube Cloud analysis, then reads the branch gate and the open issues in the changed files. A failing gate goes back to Tirion with the issues, up to two fix rounds. |
| Merger | tool step `merge` | Only on a passed gate (re-read at merge time): rebases on `origin/main`, runs the tests again and pushes to `main` without force. Nothing else writes to `main`. |
| Reviewer | agent step `reviewer` | Writes the flag's notes for the morning report from the recorded results only. |

## Nothing reaches main without SonarQube

1. Tirion's change is committed on `night-shift/<flag>` and pushed.
2. `.github/workflows/quality.yml` runs the tests and the SonarQube scan on that branch (`-Dsonar.qualitygate.wait=true`).
3. The crew reads the branch gate (`api/qualitygates/project_status?branch=`) and the open issues (`api/issues/search?branch=&resolved=false`).
4. A failing gate or open issues go back to Tirion; it fixes them, the local checks run again and the branch is pushed again (up to two rounds, then the flag is blocked for a human).
5. Only a passed gate with no open issues, still passing when re-read, is rebased, re-tested and fast-forwarded onto `main`.

A failing gate on `main` itself stops new flags from starting until it passes.

### SonarQube janitor

When a check finds no flag due, queued or running, the supervisor reads the open SonarQube issues on `main` under `sample-app/src` and queues one janitor job per file (`sonar-<file stem>` on `night-shift/sonar-<file stem>`, `src/janitor-plan.mjs`). Each job runs the same gated crew (`src/janitor-workflow.mjs`): Tirion fixes exactly those issues without changing behaviour, the change may only touch that file and `sample-app/test`, and it merges only when the branch gate passed and the targeted issues are gone on the branch. A file is not redone once merged or blocked, and is left alone after two failed attempts. The issues on `main` were planted on purpose; see [docs/seeded-sonar-issues.md](docs/seeded-sonar-issues.md).

## Running it

Needs Node.js 22.18 or later and [Tirion](https://www.tirioncode.com/reference/getting-started/install/). Copy `.env.example` to `.env` and set:

- `ANTHROPIC_API_KEY`: for the Omega agent steps (and Tirion).
- `OMEGA_MODEL`: the Omega model (default `anthropic:claude-haiku-5-5`).
- `TIRION_BIN`, `TIRION_MODEL`: the Tirion executable (default `tirion`) and model (default `claude-opus-5-5`).
- `SONAR_PROJECT_KEY`: the SonarQube Cloud project that gates `main` (required).
- `DISCORD_WEBHOOK_URL` (optional): a `https://discord.com/api/webhooks/...` URL. The supervisor then posts short live updates to Discord (shift started, resumed after a restart, flag merged with its commit link, flag blocked or failed with the reason, `main` gate failing, shift finished) and the morning report at the end, with tables turned into bullet lists. Leave it empty to run without Discord. A failed post is logged and never stops the shift, and the URL is never logged. With a webhook, updates are colour-coded cards (green merged, amber blocked or held, red failed or restart, blue shift news and the morning report) with commit and SonarQube branch links.
- `DISCORD_BOT_TOKEN`, `DISCORD_CHANNEL_ID`, `DISCORD_APPROVER_IDS` (optional, all three or none; approver ids comma separated): the supervisor posts "Retire `<flag>`?" cards for flags that agree across environments with no overrides but are not approved yet (at most 2 per check, once per flag per shift). A ✅ from a listed approver makes the flag due at once; it then goes through the normal workflow and SonarQube gate, and the bot replies when it merges or is blocked. State lives in `runs/<shift>/discord-approvals.json`; the token is never logged.

Keys come from the environment only and never appear in the logs.

```powershell
npm ci --ignore-scripts
npm test                                   # crew tests and the sample-app tests
npm run shift -- --shift night-01 --hours 6 [--interval-minutes 10]
```

CI needs the `SONAR_TOKEN` secret and the `SONAR_PROJECT_KEY` and `SONAR_ORGANIZATION` variables. The scan runs on pushes to `main` and `night-shift/**` and on manual runs, never on pull requests.

## Pull the plug

1. Start a shift: `npm run shift -- --shift night-01 --hours 6`.
2. Kill it in the middle of a flag (Ctrl+C or close the window). Ctrl+C logs "stop requested ... run the same command to resume". The checkpoints stay on disk.
3. Run the same command again. The log says `process stopped earlier; resuming (restart 1): <flag> after step <step>`. The flag continues from its Omega checkpoint, finished steps are not repeated, and merged or blocked flags are never redone. The shift keeps its original start time.

Only one supervisor runs per shift (`runs/<shift>/shift.lock`). A lock left by a dead process is taken over.

## Where to look

- `runs/<shift>/shift-log.md`: one `HH:MM role message` line per event (`shift-log.jsonl` has the same events for machines).
- `runs/<shift>/morning-report.md`: the headline, a table per flag (outcome, commit on `main`, branch gate, Tirion rounds), "What went wrong", "Needs a human", hours on shift and checks run. It is rewritten after every flag.
- `runs/<shift>/shift.json` and `runs/<shift>/flags/<flag>/events.jsonl`: state and per-flag step events. Worktrees, checkpoints and session stores are git-ignored.
- SonarQube: <https://sonarcloud.io/summary/overall?id=afreenorbit_night-shift&branch=main>

## How it was built

Tirion wrote the code from the prompts in [`docs/prompts/`](docs/prompts/). Every session, including the ones that stopped early, is listed in [`docs/tirion-sessions.md`](docs/tirion-sessions.md). Claude Code wrote the design brief ([`docs/design.md`](docs/design.md)) and the prompts and reviewed the results. Earlier, Codex helped set up the repository.
