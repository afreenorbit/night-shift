# Tests and README for `--target`

`docs/prompts/20-run-on-another-repository.md` is implemented in `src/` (uncommitted). `test/helpers/external-repo.mjs` and
`test/external-guards.test.mjs` cover the guards and pass. Write what is still missing, and nothing else:

1. `test/target.test.mjs`: `prepareTarget` in `src/target.mjs` (missing folder, not a git checkout, no config, bad JSON, bad
   config, GITHUB_REPOSITORY or SONAR_PROJECT_KEY missing or unusable, and a good target). Plain folders with an empty
   `.git` directory are enough; no git commands.
2. In the existing test file for `src/crew-config.mjs` (or a new `test/crew-config-external.test.mjs`): the new keys, their
   defaults, and every refusal. Also `inScope`, `searchPathspecs` and `testCommandText`. In the tests for
   `src/flag-plan.mjs` and `src/tirion-worker.mjs`: `legacyTests`, and that the cleanup prompt names the configured folders,
   command and titles, and says nothing about `sample-app` for another repository.
3. `test/external-shift.test.mjs`: one flag retired end to end on `makeExternalRepo`, with faked GitHub, SonarQube, model and
   Tirion, in the way the existing whole-shift or plug tests fake them (find them under `test/`). The faked Tirion writes
   `CLEANED`. Assert the flag is merged, the run folder is in the target checkout, and the report links to the target's
   repository and SonarQube project, never to this one. Keep it short.
4. README: a short section "Running it on another repository" near "Running it": what `--target` does, the two required
   settings, a small config example, `legacyTests`, and what the target must provide (a `main` branch, installed
   dependencies, SonarQube Cloud and GitHub Actions on pull requests, a token for that repository). Plain words. Add the
   new config keys where the README lists config, if it does. Do not claim that it has been run on a real project.

Rules:
- Run tests only with `node --test test/<file>.test.mjs`, for the files of points 1 and 2 only. Tests that create git
  repositories (`external-guards`, `external-shift`, `crew-deps`, `git-workspace`) always fail inside this session's sandbox;
  do not run them and do not try to work around it. A person runs them after you.
- Never run `npm`, `npm.cmd`, inline code or any other command. Anything that needs approval ends the session.
- If a test shows a bug in `src/`, fix the bug, not the test. Do not loosen a guard. Do not commit.
- Do not touch `tirion.build.toml`, `.env`, `runs/` or `sample-app/`.
