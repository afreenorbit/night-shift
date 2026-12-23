`08:18` **Supervisor** shift plug-bigapp-20261223 started: 0.4 h, a check every 5 min  
`08:18` **Supervisor** check 1: queued `ft_pcq` (keep on); 4 waiting for approval; main gate passed  
`08:18` **Supervisor** starting `ft_pcq` (keep on)  
`08:18` **Scout** found 3 mentions of `ft_pcq` in 2 files  
`08:18` **Scout** Brief for Tirion: Flag `ft_pcq` is retired as ON. **Files mentioning `ft_pcq`:** - `app/featureToggles.js`: Used in routes `/equality-and-diversity` and `/intestacy/equality-and-diversity`. - `config/default.yaml`: Mapped to LaunchDarkly key `probate-pcq`. **Branch survival:** - The `completeEqualityTask` controller is the active branch. - Remove `featureToggle.callCheckToggle` from the listed ro…  
`08:18` **Supervisor** took over the lock from process 23800, which is no longer running  
`08:18` **Supervisor** process stopped earlier; resuming (restart 1): `ft_pcq` after step scout  
`08:18` **Supervisor** rebuilt the half-made worktree on night-shift/ft_pcq: the last run stopped while git was creating it  
`08:19` **Supervisor** took over the lock from process 29412, which is no longer running  
`08:19` **Supervisor** process stopped earlier; resuming (restart 2): `ft_pcq` after step workspace  
`08:24` **Tirion** removed `ft_pcq` in 4 files (round 1, sess_9ca4b34a2a6f9160)  
`08:24` **Checks** scope ok, node {root}/node_modules/mocha/bin/mocha.js --require ./.night-shift/test-env.cjs test/unit --reporter dot --recursive --timeout 15000 --exit passed (round 1)  
`08:24` **Tirion** change for `ft_pcq` ready after 1 round (sess_9ca4b34a2a6f9160)  
`08:29` **Supervisor** pushed night-shift/ft_pcq at 135070c  
`08:29` **Supervisor** pull request #26 for night-shift/ft_pcq: https://github.com/afreenorbit/probate-frontend/pull/26  
`08:29` **SonarQube** waiting for the analysis of night-shift/ft_pcq at 135070c in PR #26 (up to 25 min)  
`08:30` **Supervisor** took over the lock from process 31140, which is no longer running  
`08:30` **Supervisor** process stopped earlier; resuming (restart 3): `ft_pcq` after step build  
`08:30` **Supervisor** pushed night-shift/ft_pcq at 135070c  
`08:30` **Supervisor** pull request #26 for night-shift/ft_pcq: https://github.com/afreenorbit/probate-frontend/pull/26  
`08:30` **SonarQube** waiting for the analysis of night-shift/ft_pcq at 135070c in PR #26 (up to 25 min)  
`08:32` **Checks** GitHub Actions passed on night-shift/ft_pcq at 135070c  
`08:32` **SonarQube** PR #26 gate passed, 0 open issues on the pull request (135070c)  
`08:32` **SonarQube** pull request gate passed, 0 open issues on night-shift/ft_pcq at 135070c (0 fix rounds) (PR #26: https://github.com/afreenorbit/probate-frontend/pull/26)  
`08:32` **Gatekeeper** The change may be merged into main as all checks passed and there are no open issues.  
`08:32` **Merger** merged `ft_pcq` into main as fc0054d (PR #26: https://github.com/afreenorbit/probate-frontend/pull/26)  
`08:32` **Reviewer** The `ft_pcq` flag has been retired. The build process was successful, and the associated pull request was merged without any failures.  
`08:32` **Supervisor** `ft_pcq` finished: merged  
`08:32` **Supervisor** `ft_pcq` is merged (fc0054d on main) (PR #26: https://github.com/afreenorbit/probate-frontend/pull/26)  
`08:32` **Supervisor** check 2: nothing new; 4 waiting for approval; main gate passed  
`08:33` **Supervisor** SonarQube janitor: no flag is due, so queued `sonar-localhost` (1 issue in `app/resources/localhost-ssl/localhost.key`), `sonar-index` (2 issues in `app/steps/ui/executors/alias/index.js`), `sonar-index-2` (2 issues in `app/steps/ui/executors/coapplicantadopteddeceasedin/index.js`), `sonar-index-3` (2 issues in `app/steps/ui/executors/coapplicantadopteddeceasedout/index.js`), `sonar-index-4` (2 issues in `app/steps/ui/executors/coapplicantadoptiondeceasedplace/index.js`), `sonar-index-5` (2 issues in `app/steps/ui/executors/coapplicantemail/index.js`), `sonar-index-6` (2 issues in `app/steps/ui/executors/coapplicantname/index.js`), `sonar-index-7` (2 issues in `app/steps/ui/executors/contactdetails/index.js`), `sonar-index-8` (2 issues in `app/steps/ui/executors/currentname/index.js`), `sonar-index-9` (2 issues in `app/steps/ui/executors/currentnamereason/index.js`), `sonar-index-10` (3 issues in `app/steps/ui/iht/ihtestatevalues/index.js`), `sonar-index-11` (2 issues in `app/steps/ui/iht/paper/index.js`), `sonar-index-12` (3 issues in `app/steps/ui/iht/probateestatevalues/index.js`), `sonar-index-13` (2 issues in `app/steps/ui/iht/value/index.js`), `sonar-index-14` (1 issue in `app/steps/ui/iht/valueassetsoutside/index.js`), `sonar-index-15` (1 issue in `app/steps/ui/payment/breakdown/index.js`), `sonar-index-16` (2 issues in `app/steps/ui/pin/signin/index.js`), `sonar-index-17` (1 issue in `app/steps/ui/stoppage/index.js`), `sonar-index-18` (3 issues in `app/steps/ui/verify/verifydod/index.js`), `sonar-index-19` (1 issue in `app/steps/ui/will/codicilsnumber/index.js`), `sonar-AdditionalExecutorInvite` (1 issue in `app/utils/AdditionalExecutorInvite.js`), `sonar-DateValidation` (3 issues in `app/utils/DateValidation.js`), `sonar-DocumentUpload` (2 issues in `app/utils/DocumentUpload.js`), `sonar-DetectDataChange` (1 issue in `app/wrappers/DetectDataChange.js`)  
`08:33` **Supervisor** SonarQube janitor starting `sonar-localhost`: 1 issue in `app/resources/localhost-ssl/localhost.key`  
`08:33` **Scout** SonarQube janitor: 1 open issue in `app/resources/localhost-ssl/localhost.key` on main (secrets:S6706)  
`08:33` **Scout** Brief for Tirion: File: `app/resources/localhost-ssl/localhost.key` 1. Issue: [BLOCKER] secrets:S6706 on line 2. - Action: This file contains a hardcoded private key. Remove the file entirely from the repository and ensure any references to it are updated to use an environment-specific secret management system or a dynamically generated local development certificate. Do not commit this file to ve…  
`08:33` **Supervisor** step workspace of `sonar-localhost` failed: Command failed: git worktree add -B night-shift/sonar-localhost C:\Users\ADMIN\OneDrive\Desktop\Afreen\probate-frontend\runs\plug-bigapp-20261223\jobs\sonar-localhost\work origin/main fatal: 'night-shift/sonar-localhost' is already used by worktree at 'C:/Users/ADMIN/OneDrive/Desktop/Afreen/probate…  
`08:33` **Supervisor** SonarQube janitor: `sonar-localhost` is failed: Command failed: git worktree add -B night-shift/sonar-localhost C:\Users\ADMIN\OneDrive\Desktop\Afreen\probate-frontend\runs\plug-bigapp-20261223\jobs\sonar-localhost\work origin/main
fatal: 'night-shift/sonar-localhost' is already used by worktree at 'C:/Users/ADMIN/OneDrive/Desktop/Afreen/probate-frontend/runs/bigapp-20261222/jobs/sonar-localhost/work'
  
`08:33` **Supervisor** SonarQube janitor starting `sonar-index`: 2 issues in `app/steps/ui/executors/alias/index.js`  
`08:33` **Scout** SonarQube janitor: 2 open issues in `app/steps/ui/executors/alias/index.js` on main (javascript:S7773)  
`08:33` **Scout** Tirion, update `app/steps/ui/executors/alias/index.js` to address the following issues: 1. Line 17: Replace global `isNaN` with `Number.isNaN`. 2. Line 18: Replace global `parseInt` with `Number.parseInt`. Ensure functional parity for all inputs and outputs.  
`08:33` **Supervisor** opened worktree on night-shift/sonar-index  
