Two tasks, in this order. Read docs/design.md first.

## A. Wire the Discord notifier (src/discord.mjs exists and is tested; do not change its behaviour)
Follow docs/prompts/05-discord.md "Wiring" section: the shift supervisor posts short live updates (shift started, resumed after a restart with the flag and step, flag merged with a short commit link, flag blocked/failed with the reason, main gate failing, shift finished) and posts the morning report at the end via `markdownForDiscord`. A failed post is logged once as a Supervisor line and never stops the shift. CLI reads DISCORD_WEBHOOK_URL. (The maintainers already added DISCORD_WEBHOOK_URL to the example env file.) Tests with a fake notifier.

## B. CI, SonarQube config, .gitignore and README
Do everything in docs/prompts/04-ci-and-docs.md, plus mention Discord in the README.

Working rules: nobody can approve commands. No inline code (`node -e`, `--eval`, `$(...)`, `sh -c`), no env or git-config inspection, no `git push`, no network calls. `git push` to temporary bare repos in tests may fail in your sandbox; do not debug that. Use file tools and plain commands: `npm test`, `node --test <file>`, `git status`, `git diff`. Finish with `npm test` green.


Do not open, read or edit any `.env*` file (they are protected; the example env file is already up to date). Continue from the current working tree: some wiring in src/shift.mjs and src/morning-report.mjs is already started.
