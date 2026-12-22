# Fix the SonarQube findings on PR #18

SonarQube rejected the pull request for `--target`. Fix the defects, not only the warnings:

1. `jssecurity:S8707`, path traversal, in `src/target.mjs` (lines 14 and 24) and through it `src/shift.mjs` (lines 90 and 256):
   `--target` accepts any path on the machine. Limit it. The target must be a folder **directly inside one allowed parent
   folder**: `NIGHT_SHIFT_TARGETS` from the environment when set, otherwise the folder that holds this repository's checkout.
   `prepareTarget` takes that parent as an option (`targetsRoot`), and the CLI passes it.
   - Accept `--target` as a folder name, or as a path that resolves to a direct child of that parent.
   - Do it the way `resolveRunDirectory` in `src/run-directory.mjs` does, which SonarQube accepts: check the folder name against
     a strict pattern (letters, digits, `.`, `_`, `-`; it must start with a letter or digit), build the path as
     `resolve(realParent, basename(name))`, check that its `dirname` is the real parent, and refuse a symbolic link or anything
     that is not a directory. Use only that rebuilt path from then on, never the raw argument.
   - The error says which parent folder is allowed and how to change it. Keep the other checks and messages.
2. `javascript:S2201` in `src/crew-config.mjs` (line 53): the return value of `test` is unused. Validate the pattern without
   an unused result, for example by returning the compiled pattern's `source` from the `try` block.

Update `test/target.test.mjs` (a target outside the parent, `..`, a nested folder, a bad name, a link if the system allows one,
a name and a path that both work), the `--target` text in the README and the usage line, and list `NIGHT_SHIFT_TARGETS` in the
README and in `.env.example` if that file exists. `test/external-shift.test.mjs` may need the new option; a person runs it.

Rules: run only `node --test test/target.test.mjs` and `node --test test/crew-config-external.test.mjs`. Never `npm`, inline
code or any other command: anything that needs approval ends the session. No `NOSONAR` and no rule exclusions. Do not commit.
Do not touch `tirion.build.toml`, `.env`, `runs/` or `sample-app/`.
