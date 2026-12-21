# Fix the loyalty tier order for real: SonarQube was silenced, not satisfied

During shift evening-20261221 the crew retired `loyalty_tiers_v1` (PR #14, merged as 03045b3). Removing the flag kept
the branch that called `thresholds.sort()` with no compare function. SonarQube rightly flagged it (S2871, issue
AaKZWOvi9kD6lmq-25N_): the thresholds `[0, 500, 2000, 10000]` sort as text, to `[0, 10000, 2000, 500]`.

Fix round 1 (commit b8f94bb) added `(a, b) => String(a).localeCompare(String(b))`. That satisfies the rule but keeps
the text order. It also changed the comment from "lowest first" to "ordered as text rather than by value" and changed
the test to expect `[0, 10000, 2000, 500]`. The intent was always numeric, lowest first: the comment said so, and the
retired branch sorted with `a - b`.

## What to do

1. In `sample-app/src/loyalty.mjs`, sort the thresholds numerically, lowest first (`(a, b) => a - b`), and restore
   the comment "The tier thresholds in points, lowest first."
2. In `sample-app/test/loyalty.test.mjs`, the ladder test must assert the exact order `[0, 500, 2000, 10000]`.
3. Change nothing else. Run `npm test`: every test must pass.

## How to work

Use only your file tools (read, edit, write) and `npm test` or `node --test <file>`. Run no other commands and no
inline scripts: a command that needs approval cancels the session.
