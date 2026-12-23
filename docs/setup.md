# Setting it up

[Back to the README](../README.md).

## Running it

Needs Node.js 22.18 or later and [Tirion](https://www.tirioncode.com/reference/getting-started/install/). Copy `.env.example` to `.env` and set:

- `ANTHROPIC_API_KEY`: for the Omega agent steps (and Tirion).
- `OMEGA_MODEL`: the Omega model (default `anthropic:claude-haiku-5-5`).
- `OMEGA_FALLBACK_MODELS` (optional): comma-separated models tried in order when a call to `OMEGA_MODEL` fails, for example `groq:openai/gpt-oss-120b,google:gemini-3.5-flash-lite`. Free-tier quotas can run out in the night; with fallbacks the agents keep working.
- `TIRION_BIN`, `TIRION_MODEL`: the Tirion executable (default `tirion`) and model (default `claude-opus-5-5`).
- `SONAR_PROJECT_KEY`: the SonarQube Cloud project that gates `main` (required; with `--target`, the target's project).
- `GITHUB_TOKEN=` (required): a fine-grained GitHub token for **this repository only**, with **Contents** and **Pull requests** read and write. The crew needs it to open, comment on and merge pull requests (for a private repository it also needs Actions read). The shift refuses to start without it. It is never printed or logged, and Tirion and the local tests do not get it. Pushing the branches uses your normal git credentials.
- `GITHUB_REPOSITORY` (optional): `owner/repo`, default `afreenorbit/night-shift`. Required with `--target`.
- `NIGHT_SHIFT_TARGETS` (optional): the one folder a `--target` checkout must sit directly inside; default: the folder that holds this checkout.
- `DISCORD_WEBHOOK_URL` (optional): a `https://discord.com/api/webhooks/...` URL. The supervisor then posts short live updates to Discord (shift started, resumed after a restart, flag merged with its commit link, flag blocked or failed with the reason, `main` gate failing) and, at the end, the morning report as two cards: a short handover (what happened and what needs you, with a link to the report) and the details, with tables turned into bullet lists. Leave it empty to run without Discord. A failed post is logged and never stops the shift, and the URL is never logged. With a webhook, updates are colour-coded cards (green merged, amber blocked or held, red failed or restart, blue shift news; the morning report is green when nothing needs you and amber otherwise) with commit and SonarQube branch links.
- `DISCORD_BOT_TOKEN`, `DISCORD_CHANNEL_ID`, `DISCORD_APPROVER_IDS` (optional, all three or none; approver ids comma separated): the supervisor posts "Retire `<flag>`?" cards for flags that agree across environments with no overrides but are not approved yet (at most 2 per check, once per flag per shift). A ✅ from a listed approver makes the flag due at once; it then goes through the normal workflow and SonarQube gate, and the bot replies when it merges or is blocked. State lives in `runs/<shift>/discord-approvals.json`; the token is never logged.

Keys come from the environment only and never appear in the logs.

```powershell
npm ci --ignore-scripts
npm test                                   # crew tests and the sample-app tests
npm run shift -- --shift night-01 --hours 6 [--interval-minutes 10]
```

CI needs the `SONAR_TOKEN` secret and the `SONAR_PROJECT_KEY` and `SONAR_ORGANIZATION` variables. The scan runs on pushes to `main`, on manual runs of `main`, and on pull requests from this repository's `night-shift/**` branches (the free plan analyses only `main` and pull requests).

### Running it on another repository

`npm run shift -- --shift night-01 --target <path>` works on another git checkout instead of this one. The checkout's own `night-shift.config.json` says what the crew may touch, its `origin` remote and its approvals file are used, and the run folder `runs/<shift>/` is written inside it. Without `--target` nothing changes.

`<path>` may also be just the folder name. The target must sit directly inside `NIGHT_SHIFT_TARGETS` (default: the folder that holds this checkout): not elsewhere, not in a nested folder, not via `..`, and not as a symbolic link. This way a wrong or injected argument cannot send the crew to another folder on the machine. Set `NIGHT_SHIFT_TARGETS` to the folder that holds your checkouts to change it.

The crew stops before it does anything if the path is not a folder, is not a git checkout, has no `night-shift.config.json`, or the config has a bad value.

Two settings are required with `--target`, and the crew never falls back to this repository's: `GITHUB_REPOSITORY` (`owner/repo` of the target) and `SONAR_PROJECT_KEY` (its SonarQube Cloud project). Every prompt, log line, report and Discord link then uses the target's folders, test command, repository and project.

An example `night-shift.config.json` for a CommonJS app with its code in `app/`, its toggles in `config/default.yaml` and its tests in `test/unit/`:

```json
{
  "app": {
    "root": ".",
    "src": "app",
    "test": "test/unit",
    "approvals": "config/approvals.json",
    "alsoSearch": ["config/default.yaml"],
    "testFilePattern": "\\.test\\.js$"
  },
  "commands": {
    "test": { "args": ["{root}/node_modules/mocha/bin/mocha.js", "--recursive", "test/unit"], "env": { "NODE_PATH": "." } }
  },
  "flagUsage": "The code reads a toggle as featureToggle.isEnabled(featureToggles, 'ft_x'); the toggles are set in config/default.yaml."
}
```

All keys are optional and default to this repository's behaviour (the `sample-app` folders and `npm test`). Paths are relative to the checkout, and a path outside it or with `..` is refused.

- `app.root`: the folder the crew may change. `"."` means the whole repository.
- `app.src`, `app.test`, `app.approvals`: the code, the tests and the approvals file. All three must be inside `app.root`.
- `app.alsoSearch`: extra files or folders where the flag must disappear too, such as a toggle file. They count for the search, for "flag still appears" and for what the crew may change. The approvals file never counts.
- `app.testFilePattern`: a regular expression for test file names.
- `commands.test`: the arguments (and optionally environment variables) of the command that replaces `npm test`. It runs with this Node binary, never through a shell, in the flag's worktree. `{root}` in an argument means the target checkout, because `node_modules` live there and the worktree has none.
- `commands.guard`: the same shape, for the behaviour guard, which runs the tests on the base against the changed source. Without it the guard uses Node's own test runner (`--test --test-reporter=tap --test-skip-pattern={skip}`), which suits tests written for `node:test`; for another runner, set it. The crew adds the guard folder's test files to the arguments. `{skip}` is replaced with a regular expression that matches the `legacyTests` titles (special characters escaped), or the `legacy behaviour (flag <name>)` rule when a flag lists none.
- `flagUsage`: one sentence on how this codebase reads a flag. The Scout and Tirion get it in place of the `isEnabled("<flag>", ...)` wording.

`legacyTests` is set per flag in the approvals file, by the person who approves the flag:

```json
{ "name": "ft_probate_fee_increase_2026", "type": "boolean", "retirementApproved": true, "approvedAfterMinutes": 0,
  "legacyTests": ["charges the old fee when the increase is switched off"] }
```

It lists the exact titles of the tests that check only the behaviour being removed (the flag's `states` are as for any flag and left out here). The behaviour guard skips those tests and nothing else, and Tirion is told to delete exactly those. The titles never come from Tirion or the Scout. A flag with an empty or malformed list is skipped, not guessed at.

What the target must provide:

- A `main` branch with the approvals file committed on it. The crew branches from, and merges into, `origin/main`.
- Its dependencies installed in the checkout you pass, so that the `{root}` commands can run. Without them every test fails and the crew blames the change.
- SonarQube Cloud and GitHub Actions running on pull requests from `night-shift/**` branches, as they do here. SonarQube's GitHub app needs access to the target repository. The crew merges only when both pass on the exact commit it pushed.
- A `GITHUB_TOKEN` for the target repository, with Contents and Pull requests read and write (Actions read for a private repository).

The guards are the same as for this repository: scope, the review rules, the test-change hold on repairs, the exact-commit check and failing closed on a missing SonarQube analysis. Offline tests cover them on a small fixture repository (`test/external-guards.test.mjs`, `test/external-shift.test.mjs`); for a real run, see [On a real codebase](runs.md#on-a-real-codebase-a-fork-of-an-hmcts-app).

