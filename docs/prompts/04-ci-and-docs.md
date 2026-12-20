Read docs/design.md, src/, sample-app/, .github/workflows/quality.yml, sonar-project.properties and README.md.

1. CI: in `.github/workflows/quality.yml`, run the `sonar` job on pushes to `main` and to `night-shift/**` branches (and `workflow_dispatch`), not on pull_request events from forks. Keep the pinned action SHAs and `-Dsonar.qualitygate.wait=true`. Add `night-shift/**` to the push trigger. The test job must run `npm test` (which now covers sample-app). Coverage must include the sample-app tests: generate lcov with `node --test --experimental-test-coverage --test-reporter=lcov --test-reporter-destination=coverage/lcov.info test/*.test.mjs sample-app/test/*.test.mjs`.

2. `sonar-project.properties`: sources `src,sample-app/src`; tests `test,sample-app/test`; test inclusions `**/*.test.mjs`; lcov path unchanged. Remove references to the deleted fixtures.

3. `.gitignore`: keep ignoring `runs/` in general, but allow committed shift logs: ignore `runs/*/flags/*/work/`, `runs/*/**/checkpoint.json`, `runs/*/**/tools.json`, `runs/*/**/subagents.json`, `runs/*/shift.lock`; keep `runs/<shift>/shift-log.md`, `shift-log.jsonl`, `shift.json`, `morning-report.md` and each flag's `events.jsonl` committable. Replace the plain `runs/` line accordingly.

4. Rewrite README.md for judges, concise and accurate to the code (read it, do not invent):
   - What the night shift does and why a real team wants it (feature-flag debt after retirements are approved).
   - The crew table: role, Omega piece (agent step / tool step / worker), what it does. Include Tirion as the Builder worker and SonarQube as the merge gate.
   - "Nothing reaches main without SonarQube" — the exact path: branch -> CI scan -> gate + issues -> Tirion fixes -> merge only on a passed gate.
   - Running it: `.env` keys (ANTHROPIC_API_KEY, OMEGA_MODEL, TIRION_BIN, TIRION_MODEL, SONAR_PROJECT_KEY), `npm test`, `npm run shift -- --shift <id> --hours 6`.
   - Pull the plug: start, kill the process mid-flag (Ctrl+C or close the window), run the same command, see "resuming" and finished steps not repeated.
   - Where to look: `runs/<shift>/shift-log.md`, `morning-report.md`, the SonarQube project link https://sonarcloud.io/summary/overall?id=afreenorbit_night-shift&branch=main.
   - How it was built: Tirion wrote the code from the prompts in `docs/prompts/` (sessions in `docs/tirion-sessions.md`); Claude Code wrote the design brief and prompts and reviewed the results; earlier Codex helped with repository setup. Be honest and short.

Working rules: nobody can approve commands. No inline code (`node -e`, `$(...)`); use file tools and plain commands (`npm test`, `git status`). Finish with `npm test` green.
