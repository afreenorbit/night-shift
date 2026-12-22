# Tests and README for the `--target` path rule

`src/target.mjs`, `src/cli.mjs` and `src/crew-config.mjs` already hold the fix from `docs/prompts/23-target-path-safety.md`:
`prepareTarget` now needs `targetsRoot`, the one folder a target may sit directly inside. Do not change `src/` unless a test
shows a bug in it. Write only:

1. `test/target.test.mjs`: pass `targetsRoot` everywhere, and add tests for: a name and a path that both work, a target outside
   the parent, `..`, a nested folder, a bad name, a missing `targetsRoot`, and a symbolic link (skip that one if the system
   refuses to make links).
2. `test/external-shift.test.mjs`: pass the new option if it calls `prepareTarget`. Do not run this file.
3. `README.md`: in "Running it on another repository", say that the target must sit directly inside `NIGHT_SHIFT_TARGETS`
   (default: the folder that holds this checkout), and why (a wrong or injected argument cannot send the crew to another folder).
   Add `NIGHT_SHIFT_TARGETS` to the settings list.

Rules: run only `node --test test/target.test.mjs`. Never `npm`, inline code or any other command. Do not open or edit any
`.env*` file, `.env.example` included: that ends the session. Do not commit. Do not touch `tirion.build.toml`, `runs/` or
`sample-app/`.
