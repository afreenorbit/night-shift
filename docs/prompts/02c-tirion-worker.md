Do item 4 of docs/prompts/02-building-blocks.md: `src/tirion-worker.mjs` and `test/tirion-worker.test.mjs` (read docs/design.md and node_modules/@future-agi/omega-core/dist/subagents.d.ts and sandbox.d.ts for the real API).

Items 1-3 are finished and reviewed: src/flag-plan.mjs, src/sonar.mjs and src/git-workspace.mjs pass all their tests on the host (`npm test`: 62/62). Inside your shell sandbox, `git push` to the temporary bare repositories in test/git-workspace.test.mjs can fail; that is a sandbox limitation, not a bug. Do not edit, debug or rerun git-workspace tests. Run your own new tests with `node --test test/tirion-worker.test.mjs`.

Working rules: nobody can approve commands. No inline code (`node -e`, `--eval`, `$(...)`, `sh -c`, piping code into an interpreter), no environment or git-config inspection, no `git push`. Use file tools and plain commands only: `node --test <file>`, `git status`, `git diff`. Delete the `runs/_experiment` folder if it exists.
