# Fix the open SonarQube issues on main in the crew's own code

SonarQube Cloud (project `afreenorbit_night-shift`, branch main, analysis of commit 8fdff6c) reports these open
issues. They are in the crew's code, not in the sample app, and they were not planted:

- AaKXtTtc23VFyXbgJAJA javascript:S8786 src/crew-config.mjs:21 - Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking.
- AaKXtTvH23VFyXbgJAJB javascript:S8786 src/git-workspace.mjs:207 - Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking.
- AaKXtTvH23VFyXbgJAJC javascript:S8786 src/git-workspace.mjs:231 - Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking.

The flagged lines:

- `src/crew-config.mjs` line 21: `return value.replace(/\\/g, "/").replace(/\/+$/, "");`
- `src/git-workspace.mjs` line 207: `const testRoot = testDir.replace(/\/+$/, "");`
- `src/git-workspace.mjs` line 231: `output.matchAll(/^\s*not ok \d+ - (.+)$/gm)`, which reads the names of failed tests from
  node --test TAP output.

## What to do

1. Rewrite each flagged expression so it cannot backtrack super-linearly, keeping its behaviour exactly:
   trailing slashes are still stripped (any number of them), and the failed-test names are still read from TAP
   lines such as `not ok 2 - the banner stays off` and indented `    not ok 1 - name`. Plain string code (a loop
   or `endsWith`, or splitting the output into lines) is fine and often clearer than a cleverer regex.
2. Add or extend tests that pin the behaviour: `normaliseConfig` with `"shop///"`, and the behaviour guard's
   failure message naming the failed test (there is a test in `test/guards.test.mjs` that already checks one name).
3. Change nothing else. Run `npm test`: every test must pass.
