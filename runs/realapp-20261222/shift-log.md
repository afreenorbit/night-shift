`14:09` **Supervisor** shift realapp-20261222 started: 0.6 h, a check every 5 min  
`14:09` **Supervisor** check 1: queued `ft_probate_fee_increase_2026` (keep on); 0 waiting for approval; main gate pending  
`14:09` **Supervisor** starting `ft_probate_fee_increase_2026` (keep on)  
`14:09` **Scout** found 5 mentions of `ft_probate_fee_increase_2026` in 4 files  
`14:09` **Scout** Tirion, flag `ft_probate_fee_increase_2026` is retired to 'on'. Files: - app/featureToggles.js: Registration of the toggle. - app/steps/ui/startapply/index.js: Contains the feature logic. - config/default.yaml: LD key mapping. - test/unit/testStartPage.js: Unit tests for the start page. Logic: - app/steps/ui/startapply/index.js: Always keep the 'true' branch for `isFtFeesIncrease2026`. Tests: - t…  
`14:09` **Supervisor** opened worktree on night-shift/ft_probate_fee_increase_2026  
`14:10` **Tirion** worked on `ft_probate_fee_increase_2026`, 4 files changed (round 1, sess_d030bfe6ea8243c4, failed): no tirion summary line (failed, exit code 1)  
`14:10` **Checks** round 1 failed: behaviour guard: main's own tests fail on this change. Keep the ft_probate_fee_increase_2026 behaviour that stays exactly as it is, and do not edit tests to fit a new behaviour; the repository tests (node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit) failed  
`14:10` **Supervisor** retrying Tirion once on `ft_probate_fee_increase_2026` with the failures  
`14:12` **Supervisor** took over the lock from process 1872, which is no longer running  
`14:12` **Supervisor** process stopped earlier; resuming (restart 1): `ft_probate_fee_increase_2026` after step workspace  
`14:14` **Tirion** removed `ft_probate_fee_increase_2026` in 4 files (round 1, sess_a55a84c0a8f5c6e8)  
`14:14` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`14:14` **Tirion** change for `ft_probate_fee_increase_2026` ready after 1 round (sess_a55a84c0a8f5c6e8)  
`14:14` **Supervisor** pushed night-shift/ft_probate_fee_increase_2026 at bbe50c9  
`14:14` **Supervisor** pull request #1 for night-shift/ft_probate_fee_increase_2026: https://github.com/afreenorbit/probate-caveats-frontend/pull/1  
`14:14` **SonarQube** waiting for the analysis of night-shift/ft_probate_fee_increase_2026 at bbe50c9 in PR #1 (up to 25 min)  
`14:14` **Checks** GitHub Actions failed `tests` (Run corepack enable && yarn install --immutable) on night-shift/ft_probate_fee_increase_2026 at bbe50c9  
`14:14` **SonarQube** stopped waiting for the analysis of night-shift/ft_probate_fee_increase_2026 at bbe50c9 in PR #1: GitHub Actions failed  
`14:14` **Supervisor** GitHub Actions fix round 1 of 2: sending `tests` (Run corepack enable && yarn install --immutable) and the node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit output to Tirion  
`14:16` **Tirion** removed `ft_probate_fee_increase_2026` in 4 files (GitHub Actions fix round 1, sess_c2a3f409853a8ab2)  
`14:16` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (GitHub Actions fix round 1)  
`14:16` **Supervisor** pushed night-shift/ft_probate_fee_increase_2026 at bbe50c9  
`14:16` **Supervisor** pull request #1 for night-shift/ft_probate_fee_increase_2026: https://github.com/afreenorbit/probate-caveats-frontend/pull/1  
`14:16` **SonarQube** waiting for the analysis of night-shift/ft_probate_fee_increase_2026 at bbe50c9 in PR #1 (up to 25 min)  
`14:16` **Checks** GitHub Actions failed `tests` (Run corepack enable && yarn install --immutable) on night-shift/ft_probate_fee_increase_2026 at bbe50c9  
`14:16` **SonarQube** stopped waiting for the analysis of night-shift/ft_probate_fee_increase_2026 at bbe50c9 in PR #1: GitHub Actions failed  
`14:16` **Supervisor** GitHub Actions fix round 2 of 2: sending `tests` (Run corepack enable && yarn install --immutable) and the node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit output to Tirion  
`14:18` **Tirion** removed `ft_probate_fee_increase_2026` in 4 files (GitHub Actions fix round 2, sess_307c7fdff9ecf977)  
`14:18` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (GitHub Actions fix round 2)  
`14:18` **Supervisor** pushed night-shift/ft_probate_fee_increase_2026 at bbe50c9  
`14:18` **Supervisor** pull request #1 for night-shift/ft_probate_fee_increase_2026: https://github.com/afreenorbit/probate-caveats-frontend/pull/1  
`14:18` **SonarQube** waiting for the analysis of night-shift/ft_probate_fee_increase_2026 at bbe50c9 in PR #1 (up to 25 min)  
`14:18` **Checks** GitHub Actions failed `tests` (Run corepack enable && yarn install --immutable) on night-shift/ft_probate_fee_increase_2026 at bbe50c9  
`14:18` **SonarQube** stopped waiting for the analysis of night-shift/ft_probate_fee_increase_2026 at bbe50c9 in PR #1: GitHub Actions failed  
`14:18` **SonarQube** GitHub Actions failed `tests` (Run corepack enable && yarn install --immutable) on night-shift/ft_probate_fee_increase_2026 at bbe50c9 (2 fix rounds) (PR #1: https://github.com/afreenorbit/probate-caveats-frontend/pull/1)  
`14:18` **Gatekeeper** The change may not be merged into main because the GitHub Actions pipeline failed during the dependency installation step. Tirion must resolve the failure in the `tests` job by fixing the `corepack enable && yarn install --immutable` command.  
`14:18` **Merger** held `ft_probate_fee_increase_2026`: GitHub Actions failed `tests` (Run corepack enable && yarn install --immutable) on night-shift/ft_probate_fee_increase_2026 at bbe50c9 after 2 fix rounds (PR #1: https://github.com/afreenorbit/probate-caveats-frontend/pull/1)  
`14:18` **Reviewer** The flag `ft_probate_fee_increase_2026` has been retired. The build failed due to a SonarQube gate error and GitHub Actions test failures, which prevented the pull request from being merged.  
`14:18` **Supervisor** `ft_probate_fee_increase_2026` finished: blocked  
`14:18` **Supervisor** `ft_probate_fee_increase_2026` is blocked (PR #1: https://github.com/afreenorbit/probate-caveats-frontend/pull/1)  
`14:18` **Supervisor** check 2: nothing new; 0 waiting for approval; main gate pending  
`14:18` **Supervisor** SonarQube janitor: no flag is due, so queued `sonar-string-utils` (1 issue in `app/components/string-utils.js`), `sonar-DateStep` (3 issues in `app/core/steps/DateStep.js`), `sonar-localhost` (1 issue in `app/resources/localhost-ssl/localhost.key`), `sonar-index` (2 issues in `app/steps/ui/payment/breakdown/index.js`)  
`14:18` **Supervisor** SonarQube janitor starting `sonar-string-utils`: 1 issue in `app/components/string-utils.js`  
`14:18` **Scout** SonarQube janitor: 1 open issue in `app/components/string-utils.js` on main (javascript:S8786)  
`14:18` **Scout** Tirion, brief for `app/components/string-utils.js`: 1. Line 10, rule javascript:S8786: Simplify the regex pattern to prevent catastrophic backtracking. Ensure the refactored expression maintains original character matching and capture group behavior. No changes to function signature or output.  
`14:18` **Supervisor** opened worktree on night-shift/sonar-string-utils  
`14:19` **Supervisor** took over the lock from process 9288, which is no longer running  
`14:19` **Supervisor** process stopped earlier; resuming (restart 2): the SonarQube janitor job `sonar-string-utils` after step workspace  
`14:19` **Tirion** SonarQube janitor changed `app/components/string-utils.js` for 1 issue, 1 file changed (round 1, sess_f418c9f2e60a2b3c)  
`14:19` **Checks** scope ok (only app/components/string-utils.js and test/unit), node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`14:19` **Tirion** SonarQube janitor change for `app/components/string-utils.js` ready after 1 round (sess_f418c9f2e60a2b3c)  
`14:19` **Supervisor** pushed night-shift/sonar-string-utils at 104b1af  
`14:19` **Supervisor** pull request #2 for night-shift/sonar-string-utils: https://github.com/afreenorbit/probate-caveats-frontend/pull/2  
`14:19` **SonarQube** waiting for the analysis of night-shift/sonar-string-utils at 104b1af in PR #2 (up to 25 min)  
`14:29` **Checks** GitHub Actions passed on night-shift/sonar-string-utils at 104b1af  
`14:29` **SonarQube** SonarQube janitor: PR #2 gate passed; 1 of 1 targeted issue gone from app/components/string-utils.js on night-shift/sonar-string-utils (104b1af)  
`14:29` **SonarQube** pull request gate passed, 1 of 1 targeted issue gone on night-shift/sonar-string-utils at 104b1af (PR #2: https://github.com/afreenorbit/probate-caveats-frontend/pull/2)  
`14:29` **Gatekeeper** The change may be merged into main as the GitHub Actions and SonarQube quality gate have both passed. All targeted issues for `app/components/string-utils.js` have been successfully resolved.  
`14:29` **Merger** merged `sonar-string-utils` into main as 93088bf (PR #2: https://github.com/afreenorbit/probate-caveats-frontend/pull/2)  
`14:29` **Reviewer** The janitor job for `sonar-string-utils` successfully fixed the regular expression performance issue in `app/components/string-utils.js`. This change was merged into main and passed all SonarQube quality gates.  
`14:29` **Supervisor** `sonar-string-utils` finished: merged  
`14:29` **Supervisor** SonarQube janitor: `sonar-string-utils` is merged (93088bf on main, 1 issue fixed) (PR #2: https://github.com/afreenorbit/probate-caveats-frontend/pull/2)  
`14:29` **Supervisor** final check: nothing new; 0 waiting for approval; main gate pending  
`14:29` **Supervisor** shift over: 0 merged, 1 blocked, 0 failed, 0 skipped, 0 not started; SonarQube janitor: 1 merged, 0 blocked, 0 failed; 3 checks, 2 restarts  
