# Repair guard verification

A clean clone of public main at `70cc7b2` received the four changed source modules, two test files and the PR #14 fixture. On Windows with Node 24.13.1, all 216 tests passed and all nine restart checks passed. The [selected log lines](repair-checks.txt) include the individual outcomes. The offline harness uses the real Omega supervisor and Git with a scripted model and simulated external services. The [live interruption](../runs/plug-20261221/shift-log.md) is recorded separately.

## Reproduce from a fresh clone

Use Git and Node 24. The checks need no service credentials or populated .env file.

```sh
git clone https://github.com/afreenorbit/night-shift.git
cd night-shift
npm ci --ignore-scripts
node --test --test-name-pattern="PR #14|repair guard|repair changing" test/guards.test.mjs test/flag-workflow.test.mjs
npm test
npm run plug-test -- --every-step
```

## What changed after PR #14

The initial flag retirement can remove tests for the retired branch. Main's original tests still check the kept behaviour. During **subsequent flag repairs** for SonarQube or GitHub Actions, the [publisher](../src/git-workspace.mjs) compares the staged test tree to the exact SHA that failed. Added, edited, renamed or deleted tests stop publication. This includes changes the worker committed locally. The [workflow](../src/flag-workflow.mjs) records the paths and holds the PR for human review.

The [fixture](../test/fixtures/pr14.json) holds the two files from [the initial PR head](https://github.com/afreenorbit/night-shift/commit/54d3893dbd61032892a0090d7853fbee7f2adc5d) and [Tirion's repair](https://github.com/afreenorbit/night-shift/commit/b8f94bb9d636edc6e12e7c2e50da0bcf8de784c1). The original test checked membership but missed ordering. The repair explicitly expected 10,000 before 500. The [replay](../test/guards.test.mjs) verifies that the guard stops that patch before commit or push and leaves the remote unchanged. A numeric comparator with the original test preserved can be pushed to the temporary remote. [PR #16](https://github.com/afreenorbit/night-shift/pull/16) separately fixed the real ordering and added a regression assertion.

![Selected output of the four repair tests](screenshots/building-the-crew/70-repair-replay.png)

## Independent patches from npm/node-semver

Run the optional [replay script](../scripts/replay-semver.mjs) with a local copy of upstream history.

```sh
git clone --no-checkout https://github.com/npm/node-semver.git ../semver-history
node scripts/replay-semver.mjs ../semver-history
```

| Upstream change | Complete patch | Control with parent tests restored |
| --- | --- | --- |
| [Tilde lower bound](https://github.com/npm/node-semver/commit/9c8692ae05416e9dbe88d95ffe2b80e6964550fe) | Held for two changed test fixtures | Source-only change allowed |
| [Dotted prerelease identifiers](https://github.com/npm/node-semver/commit/bea6028694a75e840f48b288ac019e9644cfe6e8) | Held for one changed test fixture | Source-only change allowed |

The script reads the changed files at each parent and commit, places them under the configured app root and exercises the actual publish guard against a disposable local remote. It never runs upstream code or writes to upstream. These are legitimate test updates that would need review under this conservative rule. This exercise covers publication policy only. A source-only bug can still pass if existing tests miss it. The live end-to-end run used the storefront.
