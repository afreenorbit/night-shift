`17:40` **Supervisor** shift realnight-20261222 started: 6 h, a check every 10 min  
`17:40` **Supervisor** check 1: nothing new; 3 waiting for approval; main gate passed  
`17:40` **Supervisor** SonarQube janitor: no flag is due, so queued `sonar-error` (2 issues in `app/components/error.js`), `sonar-step-utils` (1 issue in `app/components/step-utils.js`), `sonar-initSteps` (1 issue in `app/core/initSteps.js`), `sonar-localhost` (1 issue in `app/resources/localhost-ssl/localhost.key`), `sonar-index` (2 issues in `app/steps/ui/payment/breakdown/index.js`)  
`17:40` **Supervisor** SonarQube janitor starting `sonar-error`: 2 issues in `app/components/error.js`  
`17:40` **Scout** SonarQube janitor: 2 open issues in `app/components/error.js` on main (javascript:S9383)  
`17:41` **Scout** Tirion, please address the following issues in `app/components/error.js`: - Line 11: javascript:S9383 (Promise not handled). Prepend the `void` operator to the expression to explicitly ignore the promise. - Line 25: javascript:S9383 (Promise not handled). Prepend the `void` operator to the expression to explicitly ignore the promise. Ensure that the component's functionality, exports, and error h…  
`17:41` **Supervisor** opened worktree on night-shift/sonar-error  
`17:42` **Tirion** SonarQube janitor changed `app/components/error.js` for 2 issues, 1 file changed (round 1, sess_8b4b09187255d9af)  
`17:42` **Checks** scope ok (only app/components/error.js and test/unit), node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`17:42` **Tirion** SonarQube janitor change for `app/components/error.js` ready after 1 round (sess_8b4b09187255d9af)  
`17:42` **Supervisor** pushed night-shift/sonar-error at 0f0b16f  
`17:42` **Supervisor** pull request #6 for night-shift/sonar-error: https://github.com/afreenorbit/probate-caveats-frontend/pull/6  
`17:42` **SonarQube** waiting for the analysis of night-shift/sonar-error at 0f0b16f in PR #6 (up to 25 min)  
`17:44` **Checks** GitHub Actions passed on night-shift/sonar-error at 0f0b16f  
`17:44` **SonarQube** SonarQube janitor: PR #6 gate passed; 2 of 2 targeted issues gone from app/components/error.js on night-shift/sonar-error (0f0b16f)  
`17:44` **SonarQube** pull request gate passed, 2 of 2 targeted issues gone on night-shift/sonar-error at 0f0b16f (PR #6: https://github.com/afreenorbit/probate-caveats-frontend/pull/6)  
`17:44` **Gatekeeper** The change may be merged into main as all GitHub Actions passed and the SonarQube quality gate is satisfied. Furthermore, all targeted issues in `app/components/error.js` have been successfully resolved.  
`17:44` **Merger** merged `sonar-error` into main as 7330f12 (PR #6: https://github.com/afreenorbit/probate-caveats-frontend/pull/6)  
`17:44` **Reviewer** The SonarQube janitor job successfully resolved two major bug issues related to unhandled promises in `app/components/error.js`. The pull request passed all quality gate checks and was successfully merged into main.  
`17:44` **Supervisor** `sonar-error` finished: merged  
`17:44` **Supervisor** SonarQube janitor: `sonar-error` is merged (7330f12 on main, 2 issues fixed) (PR #6: https://github.com/afreenorbit/probate-caveats-frontend/pull/6)  
`17:44` **Supervisor** SonarQube janitor starting `sonar-step-utils`: 1 issue in `app/components/step-utils.js`  
`17:44` **Scout** SonarQube janitor: 1 open issue in `app/components/step-utils.js` on main (javascript:S9383)  
`17:44` **Scout** Tirion, focus on `app/components/step-utils.js`: - Line 7 [javascript:S9383]: The returned Promise is not handled. Prefix the expression with the `void` operator or add a `.catch()` block to satisfy the requirement for explicit promise handling, ensuring no functional changes to existing execution flow.  
`17:44` **Supervisor** opened worktree on night-shift/sonar-step-utils  
`17:45` **Tirion** SonarQube janitor changed `app/components/step-utils.js` for 1 issue, 1 file changed (round 1, sess_822c7a54e5ff522f)  
`17:45` **Checks** scope ok (only app/components/step-utils.js and test/unit), node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`17:45` **Tirion** SonarQube janitor change for `app/components/step-utils.js` ready after 1 round (sess_822c7a54e5ff522f)  
`17:45` **Supervisor** pushed night-shift/sonar-step-utils at 1ce2ab5  
`17:45` **Supervisor** pull request #7 for night-shift/sonar-step-utils: https://github.com/afreenorbit/probate-caveats-frontend/pull/7  
`17:45` **SonarQube** waiting for the analysis of night-shift/sonar-step-utils at 1ce2ab5 in PR #7 (up to 25 min)  
`17:47` **Checks** GitHub Actions passed on night-shift/sonar-step-utils at 1ce2ab5  
`17:47` **SonarQube** SonarQube janitor: PR #7 gate passed; 1 of 1 targeted issue gone from app/components/step-utils.js on night-shift/sonar-step-utils (1ce2ab5)  
`17:47` **SonarQube** pull request gate passed, 1 of 1 targeted issue gone on night-shift/sonar-step-utils at 1ce2ab5 (PR #7: https://github.com/afreenorbit/probate-caveats-frontend/pull/7)  
`17:47` **Gatekeeper** The change may be merged into main as the GitHub Actions and SonarQube quality gate have passed. All targeted issues for `app/components/step-utils.js` have been successfully resolved.  
`17:47` **Merger** merged `sonar-step-utils` into main as c61a808 (PR #7: https://github.com/afreenorbit/probate-caveats-frontend/pull/7)  
`17:48` **Reviewer** The SonarQube janitor job for `sonar-step-utils` successfully fixed a major bug regarding unhandled promises in `app/components/step-utils.js`. The change has been merged to main, and the quality gate passed with no remaining failures.  
`17:48` **Supervisor** `sonar-step-utils` finished: merged  
`17:48` **Supervisor** SonarQube janitor: `sonar-step-utils` is merged (c61a808 on main, 1 issue fixed) (PR #7: https://github.com/afreenorbit/probate-caveats-frontend/pull/7)  
`17:48` **Supervisor** SonarQube janitor starting `sonar-initSteps`: 1 issue in `app/core/initSteps.js`  
`17:48` **Scout** SonarQube janitor: 1 open issue in `app/core/initSteps.js` on main (javascript:S9383)  
`17:48` **Scout** Brief for Tirion: File: `app/core/initSteps.js` 1. Line 55: [MAJOR] javascript:S9383 (Promises must be awaited/handled). - Issue: An unhandled promise is returned or invoked without an await, .catch(), or void operator. - Fix: Wrap the expression in the `void` operator to explicitly ignore the promise, or ensure it is correctly awaited if the context allows, maintaining existing return signatures…  
`17:48` **Supervisor** opened worktree on night-shift/sonar-initSteps  
`17:48` **Tirion** SonarQube janitor changed `app/core/initSteps.js` for 1 issue, 1 file changed (round 1, sess_c8b3c23890cbd6dd)  
`17:48` **Checks** scope ok (only app/core/initSteps.js and test/unit), node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`17:48` **Tirion** SonarQube janitor change for `app/core/initSteps.js` ready after 1 round (sess_c8b3c23890cbd6dd)  
`17:48` **Supervisor** pushed night-shift/sonar-initSteps at fadad15  
`17:48` **Supervisor** pull request #8 for night-shift/sonar-initSteps: https://github.com/afreenorbit/probate-caveats-frontend/pull/8  
`17:48` **SonarQube** waiting for the analysis of night-shift/sonar-initSteps at fadad15 in PR #8 (up to 25 min)  
`17:50` **Checks** GitHub Actions passed on night-shift/sonar-initSteps at fadad15  
`17:50` **SonarQube** SonarQube janitor: PR #8 gate passed; 1 of 1 targeted issue gone from app/core/initSteps.js on night-shift/sonar-initSteps (fadad15)  
`17:50` **SonarQube** pull request gate passed, 1 of 1 targeted issue gone on night-shift/sonar-initSteps at fadad15 (PR #8: https://github.com/afreenorbit/probate-caveats-frontend/pull/8)  
`17:51` **Gatekeeper** The change may be merged into main as the SonarQube quality gate has passed and the targeted issue has been resolved. All GitHub Action jobs have also completed successfully.  
`17:51` **Merger** merged `sonar-initSteps` into main as 63ec492 (PR #8: https://github.com/afreenorbit/probate-caveats-frontend/pull/8)  
`17:51` **Reviewer** The `sonar-initSteps` janitor job successfully resolved the open issue regarding unhandled promises in `app/core/initSteps.js`. This change has been merged into main, and the SonarQube quality gate passed without any reported failures.  
`17:51` **Supervisor** `sonar-initSteps` finished: merged  
`17:51` **Supervisor** SonarQube janitor: `sonar-initSteps` is merged (63ec492 on main, 1 issue fixed) (PR #8: https://github.com/afreenorbit/probate-caveats-frontend/pull/8)  
`17:51` **Supervisor** check 2: nothing new; 3 waiting for approval; main gate passed  
`17:51` **Supervisor** SonarQube janitor starting `sonar-localhost`: 1 issue in `app/resources/localhost-ssl/localhost.key`  
`17:51` **Scout** SonarQube janitor: 1 open issue in `app/resources/localhost-ssl/localhost.key` on main (secrets:S6706)  
`17:51` **Scout** Tirion, regarding `app/resources/localhost-ssl/localhost.key`: - Issue (Line 2): Rule `secrets:S6706`. - Status: Blocker. - Task: This file contains a hardcoded private key. It must be revoked and rotated immediately. Since this file is for local development SSL, replace the current key and certificate with newly generated, non-committed assets. Ensure the new files are ignored by version control…  
`17:51` **Supervisor** opened worktree on night-shift/sonar-localhost  
`17:52` **Tirion** SonarQube janitor worked on `app/resources/localhost-ssl/localhost.key`, 0 files changed (round 1, sess_3a858db31a13fd4b, succeeded): tirion: completed in 20s, 6 tool calls, 2 files, claude-sonnet-5-5, 71,835 input and 1,533 output tokens, $0.06, session sess_3a858db31a13fd4b  
`17:52` **Checks** round 1 failed: no files changed  
`17:52` **Supervisor** retrying Tirion once on the SonarQube janitor job `sonar-localhost` with the failures  
`17:52` **Tirion** SonarQube janitor worked on `app/resources/localhost-ssl/localhost.key`, 0 files changed (round 2, sess_adbcc552522aaa0b, failed): no tirion summary line (failed, exit code 1)  
`17:52` **Checks** round 2 failed: no files changed  
`17:52` **Tirion** SonarQube janitor could not produce a clean change for `app/resources/localhost-ssl/localhost.key` in 2 rounds: no files changed  
`17:52` **SonarQube** nothing published for `sonar-localhost`: the change never passed the local checks  
`17:52` **Gatekeeper** This change cannot be merged because the GitHub Actions checks did not pass and a blocker vulnerability remains open for the private key file.  
`17:52` **Merger** held `sonar-localhost`: the change never passed the local checks, so it was not published  
`17:52` **Reviewer** The SonarQube janitor job for `sonar-localhost` failed to process any changes because no files were modified. Consequently, the build failed, and the update could not be published to main.  
`17:52` **Supervisor** `sonar-localhost` finished: failed  
`17:52` **Supervisor** SonarQube janitor: `sonar-localhost` is failed  
`17:52` **Supervisor** SonarQube janitor starting `sonar-index`: 2 issues in `app/steps/ui/payment/breakdown/index.js`  
`17:52` **Scout** SonarQube janitor: 2 open issues in `app/steps/ui/payment/breakdown/index.js` on main (javascript:S7773)  
`17:52` **Scout** Tirion, report for `app/steps/ui/payment/breakdown/index.js`: 1. Line 33: Rule javascript:S7773. Replace global `parseFloat` with `Number.parseFloat`. 2. Line 34: Rule javascript:S7773. Replace global `parseFloat` with `Number.parseFloat`. Maintain current behavior and return types for all calls.  
`17:52` **Supervisor** opened worktree on night-shift/sonar-index  
`17:53` **Tirion** SonarQube janitor changed `app/steps/ui/payment/breakdown/index.js` for 2 issues, 1 file changed (round 1, sess_8301c1c922cf12aa)  
`17:53` **Checks** scope ok (only app/steps/ui/payment/breakdown/index.js and test/unit), node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`17:53` **Tirion** SonarQube janitor change for `app/steps/ui/payment/breakdown/index.js` ready after 1 round (sess_8301c1c922cf12aa)  
`17:53` **Supervisor** pushed night-shift/sonar-index at f5d2292  
`17:53` **Supervisor** pull request #4 for night-shift/sonar-index: https://github.com/afreenorbit/probate-caveats-frontend/pull/4  
`17:53` **SonarQube** waiting for the analysis of night-shift/sonar-index at f5d2292 in PR #4 (up to 25 min)  
`17:55` **Checks** GitHub Actions passed on night-shift/sonar-index at f5d2292  
`17:55` **SonarQube** SonarQube janitor: PR #4 gate passed; 2 of 2 targeted issues gone from app/steps/ui/payment/breakdown/index.js on night-shift/sonar-index (f5d2292)  
`17:55` **SonarQube** pull request gate passed, 2 of 2 targeted issues gone on night-shift/sonar-index at f5d2292 (PR #4: https://github.com/afreenorbit/probate-caveats-frontend/pull/4)  
`17:55` **Gatekeeper** The pull request may be merged into main as the GitHub Actions and SonarQube quality gate both passed. All targeted issues in the specified file have been successfully resolved.  
`17:55` **Merger** merged `sonar-index` into main as 562299e (PR #4: https://github.com/afreenorbit/probate-caveats-frontend/pull/4)  
`17:55` **Reviewer** The `sonar-index` janitor job successfully resolved two code smell issues related to the use of `parseFloat`. The changes were merged into main, and the SonarQube quality gate passed without any reported failures.  
`17:55` **Supervisor** `sonar-index` finished: merged  
`17:55` **Supervisor** SonarQube janitor: `sonar-index` is merged (562299e on main, 2 issues fixed) (PR #4: https://github.com/afreenorbit/probate-caveats-frontend/pull/4)  
`18:01` **Supervisor** check 3: queued `ft_pcq_token` (keep on); 2 waiting for approval; main gate passed  
`18:01` **Supervisor** starting `ft_pcq_token` (keep on)  
`18:01` **Scout** found 5 mentions of `ft_pcq_token` in 4 files  
`18:01` **Scout** Brief for Tirion: Retirement of `ft_pcq_token` (Status: On) Files referencing `ft_pcq_token`: - app/middleware/completeEqualityTask.js - app/steps/ui/equality/index.js - config/default.yaml - test/unit/testEquality.js Check behavior: - app/steps/ui/equality/index.js: The conditional block using `isEnabled` is currently active. Keep this block and remove the `if` check. - app/middleware/completeEq…  
`18:01` **Supervisor** opened worktree on night-shift/ft_pcq_token  
`18:03` **Tirion** removed `ft_pcq_token` in 4 files (round 1, sess_e57a368bbc224c96)  
`18:03` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`18:03` **Tirion** change for `ft_pcq_token` ready after 1 round (sess_e57a368bbc224c96)  
`18:03` **Supervisor** pushed night-shift/ft_pcq_token at 9b1cb72  
`18:03` **Supervisor** pull request #9 for night-shift/ft_pcq_token: https://github.com/afreenorbit/probate-caveats-frontend/pull/9  
`18:03` **SonarQube** waiting for the analysis of night-shift/ft_pcq_token at 9b1cb72 in PR #9 (up to 25 min)  
`18:05` **Checks** GitHub Actions passed on night-shift/ft_pcq_token at 9b1cb72  
`18:05` **SonarQube** PR #9 gate passed, 0 open issues on the pull request (9b1cb72)  
`18:05` **SonarQube** pull request gate passed, 0 open issues on night-shift/ft_pcq_token at 9b1cb72 (0 fix rounds) (PR #9: https://github.com/afreenorbit/probate-caveats-frontend/pull/9)  
`18:05` **Gatekeeper** The change may be merged into main as the GitHub Actions and SonarQube quality gate have passed and there are no open issues.  
`18:05` **Merger** merged `ft_pcq_token` into main as 5ec7010 (PR #9: https://github.com/afreenorbit/probate-caveats-frontend/pull/9)  
`18:05` **Reviewer** The `ft_pcq_token` flag has been retired. The build was ready after one Tirion round, and all quality gates passed successfully.  
`18:05` **Supervisor** `ft_pcq_token` finished: merged  
`18:05` **Supervisor** `ft_pcq_token` is merged (5ec7010 on main) (PR #9: https://github.com/afreenorbit/probate-caveats-frontend/pull/9)  
`18:11` **Supervisor** check 4: nothing new; 2 waiting for approval; main gate passed  
`18:11` **Supervisor** SonarQube janitor: no flag is due, so queued `sonar-localhost` (1 issue in `app/resources/localhost-ssl/localhost.key`, attempt 2)  
`18:11` **Supervisor** SonarQube janitor starting `sonar-localhost`: 1 issue in `app/resources/localhost-ssl/localhost.key` (attempt 2)  
`18:11` **Scout** SonarQube janitor: 1 open issue in `app/resources/localhost-ssl/localhost.key` on main (secrets:S6706)  
`18:11` **Scout** Tirion, current task for `app/resources/localhost-ssl/localhost.key`: - Line 2: Rule secrets:S6706 (BLOCKER). - Fix: The file contains a hardcoded private key. - Instruction: Remove this file from the repository, rotate the key, and ensure the new key is not committed to version control. Replace its usage in the application with a reference to a secure environment variable or a secret management …  
`18:11` **Supervisor** opened worktree on night-shift/sonar-localhost  
`18:12` **Tirion** SonarQube janitor worked on `app/resources/localhost-ssl/localhost.key`, 0 files changed (round 1, sess_c53ecf3d9054e98c, succeeded): tirion: completed in 23s, 6 tool calls, 2 files, claude-sonnet-5-5, 70,262 input and 1,524 output tokens, $0.06, session sess_c53ecf3d9054e98c  
`18:12` **Checks** round 1 failed: no files changed  
`18:12` **Supervisor** retrying Tirion once on the SonarQube janitor job `sonar-localhost` with the failures  
`18:12` **Tirion** SonarQube janitor worked on `app/resources/localhost-ssl/localhost.key`, 0 files changed (round 2, sess_939d1292762e7e89, failed): no tirion summary line (failed, exit code 1)  
`18:12` **Checks** round 2 failed: no files changed  
`18:12` **Tirion** SonarQube janitor could not produce a clean change for `app/resources/localhost-ssl/localhost.key` in 2 rounds: no files changed  
`18:12` **SonarQube** nothing published for `sonar-localhost`: the change never passed the local checks  
`18:12` **Gatekeeper** The change may not be merged because the SonarQube quality gate did not pass and the GitHub Actions check was skipped. Additionally, a blocker vulnerability regarding a private key remains open in `app/resources/localhost-ssl/localhost.key`.  
`18:12` **Merger** held `sonar-localhost`: the change never passed the local checks, so it was not published  
`18:12` **Reviewer** The `sonar-localhost` janitor job failed due to a lack of file changes, meaning no issues were addressed. Consequently, the change did not reach main and the merge remains held because local checks were not passed.  
`18:12` **Supervisor** `sonar-localhost` finished: failed  
`18:12` **Supervisor** SonarQube janitor: `sonar-localhost` is failed  
`18:21` **Supervisor** check 5: nothing new; 2 waiting for approval; main gate passed  
`18:31` **Supervisor** check 6: nothing new; 2 waiting for approval; main gate passed  
`18:41` **Supervisor** check 7: nothing new; 2 waiting for approval; main gate passed  
`18:51` **Supervisor** check 8: nothing new; 2 waiting for approval; main gate passed  
`19:01` **Supervisor** check 9: nothing new; 2 waiting for approval; main gate passed  
`19:11` **Supervisor** check 10: nothing new; 2 waiting for approval; main gate passed  
`19:21` **Supervisor** check 11: nothing new; 2 waiting for approval; main gate passed  
`19:31` **Supervisor** check 12: nothing new; 2 waiting for approval; main gate passed  
`19:41` **Supervisor** check 13: queued `ft_enable_webchat` (keep on); 1 waiting for approval; main gate passed  
`19:41` **Supervisor** starting `ft_enable_webchat` (keep on)  
`19:41` **Scout** found 4 mentions of `ft_enable_webchat` in 3 files  
`19:41` **Scout** **Brief for Tirion: Retiring `ft_enable_webchat` (Status: ON)** * **Files affected:** * `app/core/steps/Step.js`: Line 64 * `app/featureToggles.js`: Line 9 * `config/default.yaml`: Lines 15-16 * **Logic:** The flag is hardcoded to be enabled. * `Step.js`: The `isFTEnabled` check evaluates to `true`. Remove the check and set `ctx.isWebChatEnabled = true`. * `featureToggles.js`: Remove the `callChe…  
`19:41` **Supervisor** opened worktree on night-shift/ft_enable_webchat  
`19:43` **Tirion** worked on `ft_enable_webchat`, 5 files changed (round 1, sess_18d705c1c436626f, succeeded): tirion: completed in 1m 05s, 14 tool calls, 6 files, claude-sonnet-5-5, 202,285 input and 4,068 output tokens, $0.15, session sess_18d705c1c436626f  
`19:43` **Checks** round 1 failed: behaviour guard: main's own tests fail on this change. Keep the ft_enable_webchat behaviour that stays exactly as it is, and do not edit tests to fit a new behaviour  
`19:43` **Supervisor** retrying Tirion once on `ft_enable_webchat` with the failures  
`19:44` **Tirion** removed `ft_enable_webchat` in 3 files (round 2, sess_1a3573699c77296a)  
`19:44` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 2)  
`19:44` **Tirion** change for `ft_enable_webchat` ready after 2 rounds (sess_18d705c1c436626f, sess_1a3573699c77296a)  
`19:44` **Supervisor** pushed night-shift/ft_enable_webchat at ad3a018  
`19:44` **Supervisor** pull request #10 for night-shift/ft_enable_webchat: https://github.com/afreenorbit/probate-caveats-frontend/pull/10  
`19:44` **SonarQube** waiting for the analysis of night-shift/ft_enable_webchat at ad3a018 in PR #10 (up to 25 min)  
`19:46` **Checks** GitHub Actions passed on night-shift/ft_enable_webchat at ad3a018  
`19:46` **SonarQube** PR #10 gate passed, 0 open issues on the pull request (ad3a018)  
`19:46` **SonarQube** pull request gate passed, 0 open issues on night-shift/ft_enable_webchat at ad3a018 (0 fix rounds) (PR #10: https://github.com/afreenorbit/probate-caveats-frontend/pull/10)  
`19:46` **Gatekeeper** The change may be merged into main as all GitHub Actions passed and the SonarQube quality gate is successful. There are no open issues requiring attention.  
`19:46` **Merger** merged `ft_enable_webchat` into main as d961350 (PR #10: https://github.com/afreenorbit/probate-caveats-frontend/pull/10)  
`19:46` **Reviewer** Flag `ft_enable_webchat` was successfully retired as on. The build was ready after two rounds and the SonarQube check passed with no failures.  
`19:46` **Supervisor** `ft_enable_webchat` finished: merged  
`19:46` **Supervisor** `ft_enable_webchat` is merged (d961350 on main) (PR #10: https://github.com/afreenorbit/probate-caveats-frontend/pull/10)  
`19:51` **Supervisor** check 14: nothing new; 1 waiting for approval; main gate passed  
`20:01` **Supervisor** check 15: nothing new; 1 waiting for approval; main gate passed  
`20:11` **Supervisor** check 16: nothing new; 1 waiting for approval; main gate passed  
`20:21` **Supervisor** check 17: nothing new; 1 waiting for approval; main gate passed  
`20:31` **Supervisor** check 18: nothing new; 1 waiting for approval; main gate passed  
`20:41` **Supervisor** check 19: nothing new; 1 waiting for approval; main gate passed  
`20:51` **Supervisor** check 20: nothing new; 1 waiting for approval; main gate passed  
`21:01` **Supervisor** check 21: nothing new; 1 waiting for approval; main gate passed  
`21:19` **Supervisor** check 22: nothing new; 1 waiting for approval; main gate passed  
`21:29` **Supervisor** check 23: nothing new; 1 waiting for approval; main gate passed  
`21:39` **Supervisor** check 24: nothing new; 1 waiting for approval; main gate passed  
`21:49` **Supervisor** check 25: queued `ft_pcq` (keep on); 0 waiting for approval; main gate passed  
`21:49` **Supervisor** starting `ft_pcq` (keep on)  
`21:49` **Scout** found 2 mentions of `ft_pcq` in 2 files  
`21:49` **Scout** Flag: `ft_pcq` (LaunchDarkly: `probate-caveats-pcq`) Status: Retired ON (Keep active behaviour) Files mentioning `ft_pcq`: - app/featureToggles.js:8 - config/default.yaml:14 Code checks: - app/featureToggles.js: The route `/equality-and-diversity` uses `callCheckToggle` for `ft_pcq`. Since the flag is retired ON, this route should remain permanently enabled, removing the toggle check logic. Tests…  
`21:49` **Supervisor** opened worktree on night-shift/ft_pcq  
`21:51` **Tirion** removed `ft_pcq` in 4 files (round 1, sess_e9285342e1a423b6)  
`21:51` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 10000 --exit passed (round 1)  
`21:51` **Tirion** change for `ft_pcq` ready after 1 round (sess_e9285342e1a423b6)  
`21:51` **Supervisor** pushed night-shift/ft_pcq at aad915c  
`21:51` **Supervisor** pull request #11 for night-shift/ft_pcq: https://github.com/afreenorbit/probate-caveats-frontend/pull/11  
`21:51` **SonarQube** waiting for the analysis of night-shift/ft_pcq at aad915c in PR #11 (up to 25 min)  
`21:53` **Checks** GitHub Actions passed on night-shift/ft_pcq at aad915c  
`21:53` **SonarQube** PR #11 gate passed, 0 open issues on the pull request (aad915c)  
`21:53` **SonarQube** pull request gate passed, 0 open issues on night-shift/ft_pcq at aad915c (0 fix rounds) (PR #11: https://github.com/afreenorbit/probate-caveats-frontend/pull/11)  
`21:53` **Gatekeeper** The change may be merged into main as the GitHub Actions passed and the SonarQube quality gate status is passed. There are no open issues requiring action from Tirion.  
`21:53` **Merger** merged `ft_pcq` into main as 1a29f87 (PR #11: https://github.com/afreenorbit/probate-caveats-frontend/pull/11)  
`21:54` **Reviewer** The flag `ft_pcq` has been retired. The build process was successful, and there were no reported failures.  
`21:54` **Supervisor** `ft_pcq` finished: merged  
`21:54` **Supervisor** `ft_pcq` is merged (1a29f87 on main) (PR #11: https://github.com/afreenorbit/probate-caveats-frontend/pull/11)  
`21:59` **Supervisor** check 26: nothing new; 0 waiting for approval; main gate passed  
`22:09` **Supervisor** check 27: nothing new; 0 waiting for approval; main gate passed  
`22:19` **Supervisor** check 28: nothing new; 0 waiting for approval; main gate passed  
`22:29` **Supervisor** check 29: nothing new; 0 waiting for approval; main gate passed  
`22:39` **Supervisor** check 30: nothing new; 0 waiting for approval; main gate passed  
`22:49` **Supervisor** check 31: nothing new; 0 waiting for approval; main gate passed  
`23:07` **Supervisor** check 32: nothing new; 0 waiting for approval; main gate passed  
`23:17` **Supervisor** check 33: nothing new; 0 waiting for approval; main gate passed  
`23:27` **Supervisor** check 34: nothing new; 0 waiting for approval; main gate passed  
`23:37` **Supervisor** check 35: nothing new; 0 waiting for approval; main gate passed  
`23:40` **Supervisor** final check: nothing new; 0 waiting for approval; main gate passed  
`23:40` **Supervisor** shift over: 3 merged, 0 blocked, 0 failed, 0 skipped, 0 not started; SonarQube janitor: 4 merged, 0 blocked, 1 failed; 36 checks, 0 restarts  
