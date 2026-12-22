Read src/crew-config.mjs, src/crew-deps.mjs, src/git-workspace.mjs, src/tirion-worker.mjs, src/cli.mjs, src/shift.mjs, src/flag-workflow.mjs, src/janitor-plan.mjs, src/janitor-workflow.mjs, src/morning-report.mjs, src/report-pack.mjs, night-shift.config.json and the tests for them.

The crew only works on this repository's own storefront. Make it able to run on **another repository's checkout**, without changing how it behaves on this one. The first target is a real Express app (mocha tests, CommonJS, `NODE_PATH=.`, LaunchDarkly toggles such as `ft_probate_fee_increase_2026` in `app/`, `config/default.yaml` and `test/unit/`), where the code reads a toggle as `featureToggle.isEnabled(featureToggles, 'ft_x')`, through a router call, or as a config key.

## What to build

1. `npm run shift -- --shift <id> --target <path>`: `<path>` is another git checkout. Its own `night-shift.config.json` gives the scope; its git remote `origin`, approvals file and `runs/<id>` folder are used instead of this repository's. Without `--target`, everything is exactly as today. The target must exist, be a git checkout and have its own `night-shift.config.json`; otherwise stop with a clear message before doing anything. `GITHUB_REPOSITORY` and `SONAR_PROJECT_KEY` still come from the environment, but with `--target` both must be set explicitly, so the crew can never fall back to this repository's defaults.
2. Config, all optional, with today's behaviour as the default:
   - `app.root` may be `"."` (the whole repository).
   - `app.alsoSearch`: extra files or folders where the flag must disappear too (for example `["config/default.yaml"]`). They count for the search, for "flag still appears", and for scope. `app.approvals` never counts.
   - `commands.test`: `{ "args": [...], "env": {...} }`, run with this Node binary (never a shell) from the worktree instead of `npm test`. The text `{root}` in an argument means the target checkout, because `node_modules` live there and not in the worktree.
   - `commands.guard`: the same shape, for the behaviour guard. The runner appends the guard folder's test files. `{skip}` in an argument is replaced with an escaped regular expression that matches the legacy tests' titles.
   - `app.testFilePattern`: a regular expression for test file names (default as today).
   - `flagUsage`: one sentence telling the Scout and Tirion how this codebase reads a flag, used in place of the `isEnabled("<flag>", ...)` wording.
3. In the approvals file a flag may list `legacyTests`: exact titles of tests that check only the behaviour being removed. The behaviour guard skips those and nothing else, and Tirion's prompt names them as the tests to delete. A flag without `legacyTests` uses today's `legacy behaviour (flag <name>)` rule. The titles come from the approver, never from Tirion or the Scout.
4. Every prompt, log line, report link and Discord card that says `sample-app`, `npm test` or links to `afreenorbit/night-shift` or its SonarQube project must use the configured paths, command, repository and project instead. The defaults must give today's text.
5. All guards stay as strict as now for a target: scope, risk review, the test-change hold on repairs, the exact-commit gate, and fail closed on a missing or unreadable SonarQube analysis.

Pass configuration explicitly where a function already takes parameters. If the module-level `CONFIG` has to depend on the target, load it once before the crew's modules use it, and keep it easy to test. Prefer the smallest change that is clear.

## Tests

Add tests for: the default behaviour being unchanged, config validation (bad paths and `..` still refused, bad regular expressions refused with a clear message), `--target` refusing a missing config or missing environment values, the custom test command and `{root}`, `alsoSearch`, `legacyTests` (listed titles skipped, an unlisted failing test still fails the guard, titles with regular expression characters escaped), and one offline end-to-end flag retirement on a small CommonJS fixture repository with its own config. Document the feature in the README under "Running it", briefly, with a small example config.

Start by reading files with your file tools; do not use the shell to explore. Use the shell only for `npm test`, `node --test <file>`, `git status` and `git diff`, each as one plain command with no pipes. Working rules: nobody can approve commands. Do not open, read or edit any `.env*` file. No inline code or wrapper shells. No `git push`, no network calls, no new dependencies. New code must be free of SonarQube smells: no regular expressions that can backtrack super-linearly, no nested ternaries, no unused code. Finish with the whole suite green.
