Read src/shift.mjs, src/flag-workflow.mjs, src/crew-deps.mjs, src/morning-report.mjs and their tests.

A due flag whose name no longer appears anywhere under `sample-app/src` or `sample-app/test` on origin/main (grepFlag returns no hits) has already been cleaned up, for example by an earlier shift. The supervisor must not start a flag workflow for it: record the flag as `skipped` with reason "already removed from the code", log it once as a Supervisor line, and count it under skipped in the morning report. Check this when the flag is about to start (not only when queued). Add tests. Do not change anything else.

Working rules: nobody can approve commands. Do not open, read or edit any `.env*` file. No inline code or wrapper shells (`node -e`, `--eval`, `$(...)`, `sh -c`, `cmd /c`, `powershell -Command`); run commands directly. No env or git-config inspection, no `git push`, no network calls. Use file tools and plain commands: `node --test <file>`, `git status`, `git diff`.
