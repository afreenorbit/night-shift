# Guards between a passing change and main

Added on 21 Dec 2026, before the evening shift. Each guard fails closed: a missing, failed or unreadable result
holds the pull request open with the reason as a comment, and the morning report lists it.

| Guard | What it checks | Where |
|---|---|---|
| Behaviour guard | main's own tests, unedited, still pass on the change. Only tests named `legacy behaviour (flag <name>)` for the flag being removed are skipped. A change that edits a test to fit new behaviour fails here even when its own `npm test` passes. Tirion gets the failure in its next round. | `behaviourGuard` in `src/git-workspace.mjs`, run with the scope check before every push |
| Conservative review | Holds the change for a person when it touches more than 6 files or 150 lines, changes the approvals file, `package.json`, `.github/` or the SonarQube config, or deletes a whole file. | `assessRisk`, rules in `night-shift.config.json` |
| Fresh base | Before merging, counts the commits main gained since the checks ran. If any: merges main into the branch (a merge commit, never a rebase), runs the scope check, the behaviour guard and `npm test` again, pushes, and waits for GitHub Actions and the SonarQube gate on the **new head**. It merges only that head, by sha. At most one refresh; if main moves again, it holds. | `mergeStep` and `refreshAndRecheck` in `src/crew-kit.mjs`, `baseFreshness` and `refreshBranch` in `src/git-workspace.mjs` |
| Stale git lock | A kill inside a git write leaves `index.lock`; the resumed crew removes it before its own git writes (it holds the shift lock, so no live git process can own it). | `clearStaleIndexLock` |

The crew's scope (app folder, sources, tests, approvals file) now comes from `night-shift.config.json`
instead of being hard-coded, and a bad value stops the crew before it starts.

## What the new checks found

**The behaviour guard, replayed on every pull request the crew has merged** (main's tests from just before each
merge, run on the merged code):

| PR | Flag | Result |
|---|---|---|
| #9 | legacy_tax_table | pass |
| #7 | gift_wrap_option | pass |
| #6 | new_email_templates | pass |
| #5 | free_shipping_threshold | pass |
| #4 | fuzzy_search | **fail**: Tirion removed the `isEnabled` parameter of the public `searchProducts`, so `searchProducts(products, "mug", null)` no longer throws a `TypeError`. The same PR edited that assertion out, so `npm test` and CI passed, and SonarQube had nothing to say. Every other retirement kept the flag-reader check (`assertFlagReader`). With the guard, Tirion would have been sent back to keep the signature. |
| #3 | holiday_discount_2025 | pass |
| #2 | rounding_v2 | pass |
| #1 | old_checkout_flow | pass |

**The pull-the-plug test at every step boundary** (`npm run plug-test -- --every-step`, offline, fakes for
Tirion, GitHub and SonarQube, real git and the real supervisor). The first run failed at the boundary right after
`build`: the kill landed inside `git add`, left `index.lock`, and the resumed publish failed, so the flag was lost.
The historical logs are `first-run-found-bugs.log` and `after-fixes-pass.log` in
`runs/plug-every-step-20261221/`. The current harness pauses before the next Omega node executes, after the
preceding checkpoint is saved. It checks that each of the nine intended boundaries was actually hit, including
the boundary from the result step to the final output. Each restart must finish with one pull request, one merge
and no repeated completed steps.

## Limits, honestly

- The boundary matrix covers a kill after the merge checkpoint and before the result is saved. The narrower case
  where GitHub accepts a merge before Omega checkpoints it is covered by the merge recovery unit test.
- The behaviour guard relies on the `legacy behaviour (flag <name>)` naming convention for the tests of the branch
  being removed. A legacy test named differently fails the guard. That is the safe direction, but it costs a round.
- The fresh-base refresh has unit tests and real-git tests. It has not yet run against GitHub; during a shift
  it triggers only when main moves while a flag is in flight.
- Reviews are rules (size, paths, deletions), not judgement. A small but wrong change still relies on the tests,
  the behaviour guard, SonarQube and the Reviewer's notes.
