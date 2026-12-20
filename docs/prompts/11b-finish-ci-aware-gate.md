A previous session worked on docs/prompts/11-ci-aware-gate.md and stopped before finishing. Its changes are in the working tree (see `git status` / `git diff`). Read that prompt, review the work against every requirement, and finish it.

Known failure: test/github-checks.test.mjs "rate limits wait as GitHub asks and are retried; errors count as not yet until the timeout". Find out whether the code or the test is wrong and fix the real cause.

End with a checklist in your final answer: each requirement of 11-ci-aware-gate.md, done or not.

Start by reading files with your file tools (read, grep, list); do not use the shell to explore. Use the shell only for `npm test`, `node --test <file>`, `git status` and `git diff`, each as a single plain command with no pipes.

Working rules: nobody can approve commands. Do not open, read or edit any `.env*` file. No inline code or wrapper shells (`node -e`, `--eval`, `$(...)`, `sh -c`, `cmd /c`, `powershell -Command`). No env or git-config inspection, no `git push`, no network calls. `git push` to temporary bare repos in tests may fail in your sandbox; do not debug that.
