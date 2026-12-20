SonarQube Cloud analysed main and the quality gate FAILED (new reliability rating D). Fix every open issue below, in the files named, without changing behaviour. Read each file around the line first.

Bugs:
- javascript:S2871 (CRITICAL) "Provide a compare function to avoid sorting elements alphabetically": src/shift.mjs:451, src/git-workspace.mjs:128, src/janitor-workflow.mjs:126, src/flag-workflow.mjs:91. Use an explicit comparator (e.g. `(a, b) => a.localeCompare(b)` for strings, numeric subtraction for numbers).
- javascript:S7727 (MAJOR) "Do not pass function directly to .findIndex/.forEach": src/janitor-workflow.mjs:48 (`predicate`), sample-app/src/recommendations.mjs:12 and sample-app/src/search.mjs:12 (`assertProduct`). Wrap in an arrow function passing only the intended arguments.

Code smells:
- javascript:S8786 (MAJOR) "Simplify this regular expression to reduce its runtime, it has super-linear performance due to backtracking": src/janitor-plan.mjs:10, src/sonar.mjs:157, sample-app/src/notifications.mjs:51. Rewrite without nested/overlapping quantifiers (or replace with simple string operations), same matching behaviour; add a test case for each that pins the behaviour.
- javascript:S2310 (MAJOR) "Remove this assignment of index": src/discord.mjs:320 (do not reassign a loop counter inside the loop; restructure the loop).

Also check the rest of src/ and sample-app/src for the same four patterns (sort without comparator, function references passed to array callbacks, backtracking regexes, loop-counter reassignment) and fix them too. Keep the seeded issues listed in docs/seeded-sonar-issues.md as they are (they are MINOR/INFO on purpose).

Working rules: nobody can approve commands. Do not open, read or edit any `.env*` file. No inline code or wrapper shells (`node -e`, `--eval`, `$(...)`, `sh -c`, `cmd /c`, `powershell -Command`); run commands directly. No env or git-config inspection, no `git push`, no network calls. `git push` to temporary bare repos in tests may fail in your sandbox; do not debug that. Use file tools and plain commands: `npm test`, `node --test <file>`, `git status`, `git diff`. Finish with `npm test` green.
