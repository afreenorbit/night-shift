Continue docs/prompts/07-plug-test-and-timeline.md (read it). Part A works: `node scripts/plug-test.mjs` passes on the host (hard kill, resume at publish, every step once, PASS in about 30 s). Do not change its behaviour.

Remaining:
1. Add the `plug-test` and `timeline` scripts to package.json.
2. `test/plug-test.test.mjs` that runs scripts/plug-test.mjs and expects exit 0 and "PASS" (skip the test with a clear message when the environment variable NIGHT_SHIFT_SKIP_PLUG_TEST is set; do not read it yourself).
3. Part B, the shift timeline page (`scripts/timeline.mjs`) and its test, exactly as described. Also make plug-test print the path of a timeline generated for its demo shift before cleanup is not needed — instead, let plug-test accept `--keep` to keep the temp folder and print where it is.

Working rules: nobody can approve commands. Do not open, read or edit any `.env*` file. No inline code (`node -e`, `--eval`, `$(...)`, `sh -c`, piping into an interpreter), no env or git-config inspection, no `git push`, no network calls. Do not run scripts/plug-test.mjs or its test yourself (git push to temp bare repos fails in your sandbox); the maintainers run it on the host. Use file tools and plain commands: `node --test test/timeline.test.mjs`, `git status`, `git diff`.
