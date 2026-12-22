`14:30` **Supervisor** shift realapp2-20261222 started: 0.75 h, a check every 5 min  
`14:30` **Supervisor** check 1: queued `ft_probate_fee_increase_2026` (keep on); 0 waiting for approval; main gate passed  
`14:30` **Supervisor** starting `ft_probate_fee_increase_2026` (keep on)  
`14:30` **Scout** found 5 mentions of `ft_probate_fee_increase_2026` in 4 files  
`14:30` **Scout** Brief for Tirion: Retirement of `ft_probate_fee_increase_2026` (Value: on) Files mentioning the flag: - app/featureToggles.js - app/steps/ui/startapply/index.js - config/default.yaml - test/unit/testStartPage.js Logic impact: - app/featureToggles.js: Remove route protection for '/start-apply'. - app/steps/ui/startapply/index.js: Remove the check; hardcode `isFtFeesIncrease2026` to `true`. Tests: …  
`14:30` **Supervisor** opened worktree on night-shift/ft_probate_fee_increase_2026  
`14:32` **Tirion** removed `ft_probate_fee_increase_2026` in 4 files (round 1, sess_d35b18e9e397c4fb)  
`14:32` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`14:32` **Tirion** change for `ft_probate_fee_increase_2026` ready after 1 round (sess_d35b18e9e397c4fb)  
`14:32` **Supervisor** pushed night-shift/ft_probate_fee_increase_2026 at c379963  
`14:32` **Supervisor** pull request #1 for night-shift/ft_probate_fee_increase_2026: https://github.com/afreenorbit/probate-caveats-frontend/pull/1  
`14:32` **SonarQube** waiting for the analysis of night-shift/ft_probate_fee_increase_2026 at c379963 in PR #1 (up to 25 min)  
`14:36` **Checks** GitHub Actions passed on night-shift/ft_probate_fee_increase_2026 at c379963  
`14:36` **SonarQube** PR #1 gate passed, 0 open issues on the pull request (c379963)  
`14:36` **SonarQube** pull request gate passed, 0 open issues on night-shift/ft_probate_fee_increase_2026 at c379963 (0 fix rounds) (PR #1: https://github.com/afreenorbit/probate-caveats-frontend/pull/1)  
`14:36` **Gatekeeper** The change may be merged into main as the GitHub Actions and SonarQube quality gate have both passed. There are no open issues requiring action.  
`14:36` **Merger** merged `ft_probate_fee_increase_2026` into main as 1a48b0c (PR #1: https://github.com/afreenorbit/probate-caveats-frontend/pull/1)  
`14:36` **Reviewer** Flag `ft_probate_fee_increase_2026` has been successfully retired. The build process was completed without any reported failures.  
`14:36` **Supervisor** `ft_probate_fee_increase_2026` finished: merged  
`14:36` **Supervisor** `ft_probate_fee_increase_2026` is merged (1a48b0c on main) (PR #1: https://github.com/afreenorbit/probate-caveats-frontend/pull/1)  
`14:36` **Supervisor** check 2: nothing new; 0 waiting for approval; main gate passed  
`14:36` **Supervisor** SonarQube janitor: no flag is due, so queued `sonar-DateStep` (3 issues in `app/core/steps/DateStep.js`), `sonar-localhost` (1 issue in `app/resources/localhost-ssl/localhost.key`), `sonar-index` (2 issues in `app/steps/ui/payment/breakdown/index.js`)  
`14:36` **Supervisor** SonarQube janitor starting `sonar-DateStep`: 3 issues in `app/core/steps/DateStep.js`  
`14:36` **Scout** SonarQube janitor: 3 open issues in `app/core/steps/DateStep.js` on main (javascript:S7773)  
`14:36` **Scout** Tirion, focus on `app/core/steps/DateStep.js`. Refactor the following lines to use the modern standard: - Line 26: Replace `parseInt` with `Number.parseInt`. - Line 27: Replace `parseInt` with `Number.parseInt`. - Line 28: Replace `parseInt` with `Number.parseInt`. Ensure functional parity is maintained; only update the function reference as requested by rule S7773.  
`14:36` **Supervisor** opened worktree on night-shift/sonar-DateStep  
`14:37` **Tirion** SonarQube janitor changed `app/core/steps/DateStep.js` for 3 issues, 1 file changed (round 1, sess_72b8e7024363960b)  
`14:37` **Checks** scope ok (only app/core/steps/DateStep.js and test/unit), node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`14:37` **Tirion** SonarQube janitor change for `app/core/steps/DateStep.js` ready after 1 round (sess_72b8e7024363960b)  
`14:37` **Supervisor** pushed night-shift/sonar-DateStep at 8aa7371  
`14:37` **Supervisor** pull request #3 for night-shift/sonar-DateStep: https://github.com/afreenorbit/probate-caveats-frontend/pull/3  
`14:37` **SonarQube** waiting for the analysis of night-shift/sonar-DateStep at 8aa7371 in PR #3 (up to 25 min)  
`14:49` **Checks** GitHub Actions passed on night-shift/sonar-DateStep at 8aa7371  
`14:49` **SonarQube** SonarQube janitor: PR #3 gate passed; 3 of 3 targeted issues gone from app/core/steps/DateStep.js on night-shift/sonar-DateStep (8aa7371)  
`14:49` **SonarQube** pull request gate passed, 3 of 3 targeted issues gone on night-shift/sonar-DateStep at 8aa7371 (PR #3: https://github.com/afreenorbit/probate-caveats-frontend/pull/3)  
`14:49` **Gatekeeper** The change may be merged into main as the GitHub Actions passed and the SonarQube quality gate status is passed. All targeted issues in `app/core/steps/DateStep.js` have been successfully resolved.  
`14:49` **Merger** merged `sonar-DateStep` into main as 2c27c91 (PR #3: https://github.com/afreenorbit/probate-caveats-frontend/pull/3)  
`14:49` **Reviewer** The `sonar-DateStep` job successfully resolved three instances of the `javascript:S7773` code smell. These changes were verified by a passing SonarQube quality gate and have been merged into main. There were no failures to report for this task.  
`14:49` **Supervisor** `sonar-DateStep` finished: merged  
`14:49` **Supervisor** SonarQube janitor: `sonar-DateStep` is merged (2c27c91 on main, 3 issues fixed) (PR #3: https://github.com/afreenorbit/probate-caveats-frontend/pull/3)  
`14:49` **Supervisor** check 3: nothing new; 0 waiting for approval; main gate passed  
`14:49` **Supervisor** SonarQube janitor starting `sonar-localhost`: 1 issue in `app/resources/localhost-ssl/localhost.key`  
`14:49` **Scout** SonarQube janitor: 1 open issue in `app/resources/localhost-ssl/localhost.key` on main (secrets:S6706)  
`14:49` **Scout** Tirion, focus on `app/resources/localhost-ssl/localhost.key`: - Line 2, rule secrets:S6706: The file contains a hardcoded private key. - Objective: Revoke the current key and remove it from the repository history. - Constraint: Replace the file content with a new, generated key or a placeholder to ensure the application environment remains functional without exposing secrets. - Requirement: Maint…  
`14:49` **Supervisor** opened worktree on night-shift/sonar-localhost  
`14:49` **Tirion** SonarQube janitor worked on `app/resources/localhost-ssl/localhost.key`, 0 files changed (round 1, sess_348f421550296317, failed): no tirion summary line (failed, exit code 1)  
`14:49` **Checks** round 1 failed: no files changed  
`14:49` **Supervisor** retrying Tirion once on the SonarQube janitor job `sonar-localhost` with the failures  
`14:50` **Tirion** SonarQube janitor worked on `app/resources/localhost-ssl/localhost.key`, 0 files changed (round 2, sess_292226c6a5958876, failed): no tirion summary line (failed, exit code 1)  
`14:50` **Checks** round 2 failed: no files changed  
`14:50` **Tirion** SonarQube janitor could not produce a clean change for `app/resources/localhost-ssl/localhost.key` in 2 rounds: no files changed  
`14:50` **SonarQube** nothing published for `sonar-localhost`: the change never passed the local checks  
`14:50` **Gatekeeper** The change may not be merged into main because it failed the local checks and did not pass the SonarQube quality gate. Specifically, the pull request still contains an open blocker vulnerability regarding a private key that must be revoked and removed.  
`14:50` **Merger** held `sonar-localhost`: the change never passed the local checks, so it was not published  
`14:50` **Reviewer** The SonarQube janitor job for `sonar-localhost` failed to process any changes because no files were modified. Consequently, the gate was skipped, and the update did not reach the main branch.  
`14:50` **Supervisor** `sonar-localhost` finished: failed  
`14:50` **Supervisor** SonarQube janitor: `sonar-localhost` is failed  
`14:50` **Supervisor** SonarQube janitor starting `sonar-index`: 2 issues in `app/steps/ui/payment/breakdown/index.js`  
`14:50` **Scout** SonarQube janitor: 2 open issues in `app/steps/ui/payment/breakdown/index.js` on main (javascript:S7773)  
`14:50` **Scout** Tirion, report for `app/steps/ui/payment/breakdown/index.js`: 1. Line 33: Rule javascript:S7773. Replace `parseFloat` with `Number.parseFloat`. 2. Line 34: Rule javascript:S7773. Replace `parseFloat` with `Number.parseFloat`. Maintain current logic, exports, and behavior.  
`14:50` **Supervisor** opened worktree on night-shift/sonar-index  
`14:51` **Tirion** SonarQube janitor changed `app/steps/ui/payment/breakdown/index.js` for 2 issues, 1 file changed (round 1, sess_e363bfc87d70f57b)  
`14:51` **Checks** scope ok (only app/steps/ui/payment/breakdown/index.js and test/unit), node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`14:51` **Tirion** SonarQube janitor change for `app/steps/ui/payment/breakdown/index.js` ready after 1 round (sess_e363bfc87d70f57b)  
`14:51` **Supervisor** pushed night-shift/sonar-index at a7bdbf0  
`14:51` **Supervisor** pull request #4 for night-shift/sonar-index: https://github.com/afreenorbit/probate-caveats-frontend/pull/4  
`14:51` **SonarQube** waiting for the analysis of night-shift/sonar-index at a7bdbf0 in PR #4 (up to 25 min)  
`14:54` **Checks** GitHub Actions passed on night-shift/sonar-index at a7bdbf0  
`14:54` **SonarQube** SonarQube janitor: PR #4 gate passed; 2 of 2 targeted issues gone from app/steps/ui/payment/breakdown/index.js on night-shift/sonar-index (a7bdbf0)  
`14:54` **SonarQube** pull request gate passed, 2 of 2 targeted issues gone on night-shift/sonar-index at a7bdbf0 (PR #4: https://github.com/afreenorbit/probate-caveats-frontend/pull/4)  
`14:54` **Gatekeeper** The pull request may be merged as the GitHub Actions and SonarQube quality gate have both passed. All targeted issues in `app/steps/ui/payment/breakdown/index.js` have been successfully resolved.  
`14:55` **Merger** held `sonar-index`: the SonarQube pull request gate reads pending at merge time (PR #4: https://github.com/afreenorbit/probate-caveats-frontend/pull/4)  
`14:56` **Reviewer** The `sonar-index` janitor job successfully resolved two code smell issues related to the use of `parseFloat`. Although the SonarQube quality gate passed, the changes have not yet reached main as the pull request remains held pending merge.  
`14:56` **Supervisor** `sonar-index` finished: blocked  
`14:56` **Supervisor** SonarQube janitor: `sonar-index` is blocked (PR #4: https://github.com/afreenorbit/probate-caveats-frontend/pull/4)  
`14:56` **Supervisor** check 4: nothing new; 0 waiting for approval; main gate passed  
`14:56` **Supervisor** SonarQube janitor: no flag is due, so queued `sonar-localhost` (1 issue in `app/resources/localhost-ssl/localhost.key`, attempt 2)  
`14:56` **Supervisor** SonarQube janitor starting `sonar-localhost`: 1 issue in `app/resources/localhost-ssl/localhost.key` (attempt 2)  
`14:56` **Scout** SonarQube janitor: 1 open issue in `app/resources/localhost-ssl/localhost.key` on main (secrets:S6706)  
`14:56` **Scout** Tirion, current task for `app/resources/localhost-ssl/localhost.key`: - Line 2: Rule S6706 [BLOCKER] - The file contains a hardcoded private key. - Action: Generate a new private key, rotate the secret, and remove the hardcoded key from version control. - Requirement: Maintain existing file structure and path; ensure the new key remains compatible with the local development environment while reme…  
`14:56` **Supervisor** opened worktree on night-shift/sonar-localhost  
`14:56` **Tirion** SonarQube janitor worked on `app/resources/localhost-ssl/localhost.key`, 0 files changed (round 1, sess_c2efe59627b2d2e9, succeeded): tirion: completed in 17s, 4 tool calls, 2 files, claude-sonnet-5-5, 53,140 input and 1,229 output tokens, $0.05, session sess_c2efe59627b2d2e9  
`14:56` **Checks** round 1 failed: no files changed  
`14:56` **Supervisor** retrying Tirion once on the SonarQube janitor job `sonar-localhost` with the failures  
`14:57` **Tirion** SonarQube janitor worked on `app/resources/localhost-ssl/localhost.key`, 0 files changed (round 2, sess_3bbf9101be5ea450, failed): no tirion summary line (failed, exit code 1)  
`14:57` **Checks** round 2 failed: no files changed  
`14:57` **Tirion** SonarQube janitor could not produce a clean change for `app/resources/localhost-ssl/localhost.key` in 2 rounds: no files changed  
`14:57` **SonarQube** nothing published for `sonar-localhost`: the change never passed the local checks  
`14:57` **Gatekeeper** The change may not be merged into main because it failed the local checks and did not pass the SonarQube quality gate. Specifically, a blocker vulnerability concerning an exposed private key remains open in `app/resources/localhost-ssl/localhost.key`.  
`14:57` **Merger** held `sonar-localhost`: the change never passed the local checks, so it was not published  
`14:57` **Reviewer** The janitor job for `sonar-localhost` failed because no files were changed and the pull request did not pass local checks. As a result, the changes were not published to the main branch and no issues were resolved.  
`14:57` **Supervisor** `sonar-localhost` finished: failed  
`14:57` **Supervisor** SonarQube janitor: `sonar-localhost` is failed  
`15:01` **Supervisor** check 5: nothing new; 0 waiting for approval; main gate passed  
`15:06` **Supervisor** check 6: nothing new; 0 waiting for approval; main gate passed  
`15:11` **Supervisor** check 7: nothing new; 0 waiting for approval; main gate passed  
`15:15` **Supervisor** final check: nothing new; 0 waiting for approval; main gate passed  
`15:15` **Supervisor** shift over: 1 merged, 0 blocked, 0 failed, 0 skipped, 0 not started; SonarQube janitor: 1 merged, 1 blocked, 1 failed; 8 checks, 0 restarts  
