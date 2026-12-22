# Finish "run on another repository"

An earlier session implemented `docs/prompts/20-run-on-another-repository.md` in `src/` and then lost its connection. Its
code is uncommitted in this checkout (see `src/target.mjs`, `src/crew-config.mjs`, `src/git-workspace.mjs`,
`src/tirion-worker.mjs`, `src/flag-plan.mjs`, `src/cli.mjs`). The existing tests pass. Read prompt 20 first, then do only what
is still missing:

1. Check each requirement of prompt 20 against the code. Fix gaps and bugs. Do not loosen any guard: the kept-test rule, the
   behaviour guard, the repair guard, the allowed-paths check and the no-flag-left check stay as strict as they are for the
   sample shop. With no `--target`, behaviour stays exactly as it was.
2. Write the tests prompt 20 asks for under `test/`, including the offline end-to-end fixture: a temporary git repository laid
   out like a real app (`app/`, `test/unit/`, `config/`, a config file and an approvals file with `legacyTests`), with no
   network and no real model.
3. Write the README section prompt 20 asks for. Plain words, short.

Rules: run tests only with `node --test test/<file>.test.mjs` (never `npm`, never `npm.cmd`, both break this session). Run
one or two files at a time. Do not touch `tirion.build.toml`, `.env`, `runs/` or `sample-app/`. Do not commit.
