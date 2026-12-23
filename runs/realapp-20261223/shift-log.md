`13:18` **Supervisor** shift realapp-20261223 started: 6 h, a check every 10 min  
`13:18` **Supervisor** check 1: queued `ft_pcq` (keep on), `ft_will_condition` (keep on); 5 waiting for approval; main gate passed  
`13:18` **Supervisor** skipped `ft_pcq`: already removed from the code  
`13:18` **Supervisor** starting `ft_will_condition` (keep on)  
`13:18` **Scout** found 34 mentions of `ft_will_condition` in 16 files  
`13:18` **Scout** Tirion, flag `ft_will_condition` is retired as "on". **Files:** `app/featureToggles.js`, `app/steps/ui/deceased/married/index.js`, `app/steps/ui/summary/includes/codicilsconditions.njk`, `app/steps/ui/summary/includes/willconditions.njk`, `app/steps/ui/summary/index.js`, `app/steps/ui/summary/template.html`, `app/steps/ui/will/codicils/index.js`, `app/steps/ui/will/codicilsnumber/index.js`, `conf…  
`13:18` **Supervisor** opened worktree on night-shift/ft_will_condition  
`13:21` **Supervisor** took over the lock from process 24468, which is no longer running  
`13:21` **Supervisor** process stopped earlier; resuming (restart 1): `ft_will_condition` after step workspace  
`13:28` **Tirion** removed `ft_will_condition` in 17 files (round 1, sess_023518b7c67b5135)  
`13:28` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 15000 --exit passed (round 1)  
`13:28` **Tirion** change for `ft_will_condition` ready after 1 round (sess_023518b7c67b5135)  
`13:28` **Supervisor** pushed night-shift/ft_will_condition at 368a0c6  
`13:28` **Supervisor** pull request #28 for night-shift/ft_will_condition: https://github.com/afreenorbit/probate-frontend/pull/28  
`13:28` **SonarQube** waiting for the analysis of night-shift/ft_will_condition at 368a0c6 in PR #28 (up to 25 min)  
`13:29` **Supervisor** took over the lock from process 16392, which is no longer running  
`13:29` **Supervisor** process stopped earlier; resuming (restart 2): `ft_will_condition` after step build  
`13:29` **Supervisor** restarted during publishing: night-shift/ft_will_condition was already pushed at 368a0c6, 0 repair rounds used  
`13:29` **Supervisor** pull request #28 for night-shift/ft_will_condition: https://github.com/afreenorbit/probate-frontend/pull/28  
`13:29` **SonarQube** waiting for the analysis of night-shift/ft_will_condition at 368a0c6 in PR #28 (up to 25 min)  
`13:30` **Checks** GitHub Actions failed `tests` (Unit and component tests with coverage) on night-shift/ft_will_condition at 368a0c6  
`13:30` **SonarQube** stopped waiting for the analysis of night-shift/ft_will_condition at 368a0c6 in PR #28: GitHub Actions failed  
`13:30` **Supervisor** GitHub Actions fix round 1 of 2: sending `tests` (Unit and component tests with coverage) and the node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 15000 --exit output to Tirion  
`13:39` **Tirion** removed `ft_will_condition` in 17 files (GitHub Actions fix round 1, sess_86d960d580174185)  
`13:39` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 15000 --exit passed (GitHub Actions fix round 1)  
`13:41` **Supervisor** took over the lock from process 22556, which is no longer running  
`13:41` **Supervisor** process stopped earlier; resuming (restart 3): `ft_will_condition` after step build  
`13:41` **Supervisor** restarted during publishing: night-shift/ft_will_condition was already pushed at 368a0c6, 0 repair rounds used; dropped the unfinished repair in app/steps/ui/summary/includes/codicilsconditions.njk, app/steps/ui/summary/includes/willconditions.njk  
`13:41` **Supervisor** pull request #28 for night-shift/ft_will_condition: https://github.com/afreenorbit/probate-frontend/pull/28  
`13:41` **SonarQube** waiting for the analysis of night-shift/ft_will_condition at 368a0c6 in PR #28 (up to 25 min)  
`13:41` **Checks** GitHub Actions failed `tests` (Unit and component tests with coverage) on night-shift/ft_will_condition at 368a0c6  
`13:41` **SonarQube** stopped waiting for the analysis of night-shift/ft_will_condition at 368a0c6 in PR #28: GitHub Actions failed  
`13:41` **Supervisor** GitHub Actions fix round 1 of 2: sending `tests` (Unit and component tests with coverage) and the node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 15000 --exit output to Tirion  
`13:56` **Tirion** removed `ft_will_condition` in 17 files (GitHub Actions fix round 1, sess_dd2624e3d6f65d0d)  
`13:56` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 15000 --exit passed (GitHub Actions fix round 1)  
`13:56` **Supervisor** step publish of `ft_will_condition` failed: Command failed: git push --force-with-lease origin night-shift/ft_will_condition To https://github.com/afreenorbit/probate-frontend.git ! [rejected] night-shift/ft_will_condition -> night-shift/ft_will_condition (stale info) error: failed to push some refs to 'https://github.com/afreenorbit/probate…  
`13:56` **Supervisor** `ft_will_condition` is failed: Command failed: git push --force-with-lease origin night-shift/ft_will_condition
To https://github.com/afreenorbit/probate-frontend.git
 ! [rejected]        night-shift/ft_will_condition -> night-shift/ft_will_condition (stale info)
error: failed to push some refs to 'https://github.com/afreenorbit/probate-frontend.git'
 (PR #28: https://github.com/afreenorbit/probate-frontend/pull/28)  
`13:56` **Supervisor** check 2: queued `ft_pcq_token` (keep on); 4 waiting for approval; main gate passed  
`13:56` **Supervisor** skipped `ft_pcq_token`: already removed from the code  
`14:06` **Supervisor** check 3: nothing new; 4 waiting for approval; main gate passed  
`14:06` **Supervisor** SonarQube janitor: no flag is due, so queued `sonar-localhost-1223-0748` (1 issue in `app/resources/localhost-ssl/localhost.key`), `sonar-index-1223-0748` (2 issues in `app/steps/ui/executors/alias/index.js`), `sonar-index-1223-0748-2` (2 issues in `app/steps/ui/executors/coapplicantadopteddeceasedin/index.js`), `sonar-index-1223-0748-3` (2 issues in `app/steps/ui/executors/coapplicantadopteddeceasedout/index.js`), `sonar-index-1223-0748-4` (2 issues in `app/steps/ui/executors/coapplicantadoptiondeceasedplace/index.js`), `sonar-index-1223-0748-5` (2 issues in `app/steps/ui/executors/coapplicantemail/index.js`), `sonar-index-1223-0748-6` (2 issues in `app/steps/ui/executors/coapplicantname/index.js`), `sonar-index-1223-0748-7` (2 issues in `app/steps/ui/executors/contactdetails/index.js`), `sonar-index-1223-0748-8` (2 issues in `app/steps/ui/executors/currentname/index.js`), `sonar-index-1223-0748-9` (2 issues in `app/steps/ui/executors/currentnamereason/index.js`), `sonar-index-1223-0748-10` (3 issues in `app/steps/ui/iht/ihtestatevalues/index.js`), `sonar-index-1223-0748-11` (2 issues in `app/steps/ui/iht/paper/index.js`), `sonar-index-1223-0748-12` (3 issues in `app/steps/ui/iht/probateestatevalues/index.js`), `sonar-index-1223-0748-13` (2 issues in `app/steps/ui/iht/value/index.js`), `sonar-index-1223-0748-14` (1 issue in `app/steps/ui/iht/valueassetsoutside/index.js`), `sonar-index-1223-0748-15` (1 issue in `app/steps/ui/payment/breakdown/index.js`), `sonar-index-1223-0748-16` (2 issues in `app/steps/ui/pin/signin/index.js`), `sonar-index-1223-0748-17` (1 issue in `app/steps/ui/stoppage/index.js`), `sonar-index-1223-0748-18` (3 issues in `app/steps/ui/verify/verifydod/index.js`), `sonar-index-1223-0748-19` (1 issue in `app/steps/ui/will/codicilsnumber/index.js`), `sonar-AdditionalExecutorInvite-1223-0748` (1 issue in `app/utils/AdditionalExecutorInvite.js`), `sonar-DateValidation-1223-0748` (3 issues in `app/utils/DateValidation.js`), `sonar-DocumentUpload-1223-0748` (2 issues in `app/utils/DocumentUpload.js`), `sonar-DetectDataChange-1223-0748` (1 issue in `app/wrappers/DetectDataChange.js`)  
`14:06` **Supervisor** SonarQube janitor starting `sonar-localhost-1223-0748`: 1 issue in `app/resources/localhost-ssl/localhost.key`  
`14:06` **Scout** SonarQube janitor: 1 open issue in `app/resources/localhost-ssl/localhost.key` on main (secrets:S6706)  
`14:06` **Scout** Brief for Tirion: File: `app/resources/localhost-ssl/localhost.key` - Issue: line 2, rule `secrets:S6706` [BLOCKER] - Diagnosis: Hardcoded private key detected in source control. - Fix: Revoke this key immediately. Remove the file from the repository and delete its history from git. Replace with a mechanism to inject the key at runtime via environment variables or a secure secret manager. Ensure …  
`14:06` **Supervisor** opened worktree on night-shift/sonar-localhost-1223-0748  
`14:08` **Tirion** SonarQube janitor worked on `app/resources/localhost-ssl/localhost.key`, 0 files changed (round 1, sess_e8c7adc26583d08c, succeeded): tirion: completed in 29s, 6 tool calls, 2 files, claude-sonnet-5-5, 75,666 input and 1,928 output tokens, $0.07, session sess_e8c7adc26583d08c  
`14:08` **Checks** round 1 failed: no files changed  
`14:08` **Supervisor** retrying Tirion once on the SonarQube janitor job `sonar-localhost-1223-0748` with the failures  
