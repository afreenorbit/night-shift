Continue docs/prompts/02-building-blocks.md (read it, and docs/design.md). Items 1 and 2 are done (src/flag-plan.mjs, src/sonar.mjs). src/git-workspace.mjs and test/git-workspace.test.mjs exist: review them against item 3 and finish them. Then do item 4 (src/tirion-worker.mjs + tests with a fake tirion command).

Git safety: never push to the real `origin` of this repository and never run `git push` yourself in a shell. All pushes happen only inside test code, against a temporary bare repository created by the test. If you need to try git behaviour, write a test.

Working rules: nobody can approve commands. No inline code (`node -e`, `--eval`, `$(...)`, piping code into an interpreter). Use file tools and plain commands: `npm test`, `node --test <files>`, `git status`, `git diff`. Finish with `npm test` green.
