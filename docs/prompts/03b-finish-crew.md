Your previous session on docs/prompts/03-crew-and-shift.md was cut off near the end. Read that prompt and docs/design.md, then review src/flag-workflow.mjs, src/shift.mjs, src/morning-report.mjs, src/crew-deps.mjs, src/cli.mjs and their tests against every requirement in it. Fix anything missing or wrong.

Known failure: test/crew-deps.test.mjs "reads approvals and flag mentions from origin/main" — grepFlag must only search `sample-app/src` and `sample-app/test` (approvals.json mentions every flag and is not code to clean up). Fix the code, not the test.

At the end, write a short checklist in your final answer: each requirement of 03-crew-and-shift.md, done or not.

Working rules: nobody can approve commands. No inline code (`node -e`, `--eval`, `$(...)`, `sh -c`, piping into an interpreter), no env or git-config inspection, no `git push`, no network calls. `git push` to temporary bare repositories inside tests can fail in your sandbox; that is a sandbox limitation, do not debug it. Use file tools and plain commands only: `npm test`, `node --test <file>`, `git status`, `git diff`.
