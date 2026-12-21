`02:17` **Supervisor** shift night-20261221 started: 6 h, a check every 10 min  
`02:17` **Supervisor** asked Discord to approve retiring `gift_wrap_option` (keep on)  
`02:17` **Supervisor** asked Discord to approve retiring `legacy_tax_table` (keep off)  
`02:17` **Supervisor** check 1: queued `old_checkout_flow` (keep on); skipped `ml_recommendations`, `checkout_v2`, `guildgate_kill_switch`; 7 waiting for approval; main gate passed  
`02:17` **Supervisor** skipped `ml_recommendations`: inconsistent or invalid environment states  
`02:17` **Supervisor** skipped `checkout_v2`: retirement has not been approved  
`02:17` **Supervisor** skipped `guildgate_kill_switch`: excluded control flag  
`02:17` **Supervisor** skipped `old_checkout_flow`: already removed from the code  
`02:27` **Supervisor** check 2: nothing new; 7 waiting for approval; main gate passed  
`02:37` **Supervisor** check 3: nothing new; 7 waiting for approval; main gate passed  
`02:47` **Supervisor** check 4: nothing new; 7 waiting for approval; main gate passed  
`02:57` **Supervisor** check 5: nothing new; 7 waiting for approval; main gate passed  
`03:07` **Supervisor** check 6: queued `rounding_v2` (keep on); 6 waiting for approval; main gate passed  
`03:07` **Supervisor** starting `rounding_v2` (keep on)  
`03:07` **Scout** found 3 mentions of `rounding_v2` in 2 files  
`03:07` **Scout** Flag: `rounding_v2` (Retired ON) Files: - `sample-app/src/pricing.mjs` - `sample-app/test/pricing.test.mjs` Logic check: - `pricing.mjs`: The `if (isEnabled("rounding_v2"))` block survives. Tests to remove: - `pricing.test.mjs`: Test case "legacy behaviour (flag rounding_v2): half a cent rounds up" (lines 49-50).  
`03:07` **Supervisor** opened worktree on night-shift/rounding_v2  
`03:11` **Tirion** removed `rounding_v2` in 2 files (round 1, sess_78885905c000d467)  
`03:11` **Checks** scope ok, npm test passed (round 1)  
`03:11` **Tirion** change for `rounding_v2` ready after 1 round (sess_78885905c000d467)  
`03:11` **Supervisor** pushed night-shift/rounding_v2 at dae90f5  
`03:11` **Supervisor** pull request #2 for night-shift/rounding_v2: https://github.com/afreenorbit/night-shift/pull/2  
`03:11` **SonarQube** waiting for the analysis of night-shift/rounding_v2 at dae90f5 in PR #2 (up to 25 min)  
`03:18` **Checks** GitHub Actions passed on night-shift/rounding_v2 at dae90f5  
`03:18` **SonarQube** PR #2 gate passed, 0 open issues on the pull request (dae90f5)  
`03:18` **SonarQube** pull request gate passed, 0 open issues on night-shift/rounding_v2 at dae90f5 (0 fix rounds) (PR #2: https://github.com/afreenorbit/night-shift/pull/2)  
`03:18` **Gatekeeper** The change may be merged into main as the GitHub Actions and SonarQube quality gate have both passed with no outstanding issues.  
`03:18` **Merger** merged `rounding_v2` into main as 03f840d (PR #2: https://github.com/afreenorbit/night-shift/pull/2)  
`03:18` **Reviewer** Flag `rounding_v2` has been successfully retired. The build process was completed after one round, and all associated checks and merges were finalized without any reported failures.  
`03:18` **Supervisor** `rounding_v2` finished: merged  
`03:18` **Supervisor** `rounding_v2` is merged (03f840d on main) (PR #2: https://github.com/afreenorbit/night-shift/pull/2)  
`03:18` **Supervisor** check 7: nothing new; 6 waiting for approval; main gate passed  
`03:28` **Supervisor** check 8: nothing new; 6 waiting for approval; main gate passed  
`03:38` **Supervisor** check 9: nothing new; 6 waiting for approval; main gate passed  
`03:48` **Supervisor** check 10: queued `holiday_discount_2025` (keep off); 5 waiting for approval; main gate passed  
`03:48` **Supervisor** starting `holiday_discount_2025` (keep off)  
`03:48` **Scout** found 3 mentions of `holiday_discount_2025` in 2 files  
`03:48` **Scout** Brief for Tirion: Flag `holiday_discount_2025` (retired: OFF) Files: - `sample-app/src/pricing.mjs` - `sample-app/test/pricing.test.mjs` Logic: - `pricing.mjs`: The `if (isEnabled("holiday_discount_2025"))` block is dead code and must be removed. The logic inside the `else` branch (or the path taken when false) survives. Tests: - `pricing.test.mjs`: The test "legacy behaviour (flag holiday_discou…  
`03:48` **Supervisor** opened worktree on night-shift/holiday_discount_2025  
`03:51` **Tirion** removed `holiday_discount_2025` in 2 files (round 1, sess_b583f486ec10e383)  
`03:51` **Checks** scope ok, npm test passed (round 1)  
`03:51` **Tirion** change for `holiday_discount_2025` ready after 1 round (sess_b583f486ec10e383)  
`03:52` **Supervisor** pushed night-shift/holiday_discount_2025 at 006d84b  
`03:52` **Supervisor** pull request #3 for night-shift/holiday_discount_2025: https://github.com/afreenorbit/night-shift/pull/3  
`03:52` **SonarQube** waiting for the analysis of night-shift/holiday_discount_2025 at 006d84b in PR #3 (up to 25 min)  
`03:57` **Checks** GitHub Actions passed on night-shift/holiday_discount_2025 at 006d84b  
`03:57` **SonarQube** PR #3 gate passed, 0 open issues on the pull request (006d84b)  
`03:57` **SonarQube** pull request gate passed, 0 open issues on night-shift/holiday_discount_2025 at 006d84b (0 fix rounds) (PR #3: https://github.com/afreenorbit/night-shift/pull/3)  
`03:57` **Gatekeeper** The change may be merged into main as the GitHub Actions passed and the SonarQube quality gate is satisfied. There are no open issues requiring attention.  
`03:57` **Merger** merged `holiday_discount_2025` into main as 4804cfc (PR #3: https://github.com/afreenorbit/night-shift/pull/3)  
`03:57` **Reviewer** The `holiday_discount_2025` flag was retired and successfully merged into the codebase. There were no failures recorded during the build or review process for this flag.  
`03:57` **Supervisor** `holiday_discount_2025` finished: merged  
`03:57` **Supervisor** `holiday_discount_2025` is merged (4804cfc on main) (PR #3: https://github.com/afreenorbit/night-shift/pull/3)  
`03:58` **Supervisor** check 11: nothing new; 5 waiting for approval; main gate passed  
`04:08` **Supervisor** check 12: nothing new; 5 waiting for approval; main gate passed  
`04:18` **Supervisor** check 13: nothing new; 5 waiting for approval; main gate passed  
`04:28` **Supervisor** check 14: nothing new; 5 waiting for approval; main gate passed  
`04:38` **Supervisor** check 15: nothing new; 5 waiting for approval; main gate passed  
`04:48` **Supervisor** check 16: queued `fuzzy_search` (keep on); 4 waiting for approval; main gate passed  
`04:48` **Supervisor** starting `fuzzy_search` (keep on)  
`04:48` **Scout** found 3 mentions of `fuzzy_search` in 2 files  
`04:48` **Scout** Brief for Tirion: * Flag `fuzzy_search` is retired as ON. * `sample-app/src/search.mjs`: Line 19 contains a negated check (`!isEnabled`). Since the flag is ON, the `if` block must be removed. * `sample-app/test/search.test.mjs`: Lines 41-42 contain a test suite for the legacy behavior (OFF). This test should be deleted as it is no longer valid.  
`04:48` **Supervisor** opened worktree on night-shift/fuzzy_search  
`04:51` **Tirion** removed `fuzzy_search` in 2 files (round 1, sess_637923a260a949ef)  
`04:51` **Checks** scope ok, npm test passed (round 1)  
`04:51` **Tirion** change for `fuzzy_search` ready after 1 round (sess_637923a260a949ef)  
`04:51` **Supervisor** pushed night-shift/fuzzy_search at 89eb209  
`04:52` **Supervisor** pull request #4 for night-shift/fuzzy_search: https://github.com/afreenorbit/night-shift/pull/4  
`04:52` **SonarQube** waiting for the analysis of night-shift/fuzzy_search at 89eb209 in PR #4 (up to 25 min)  
`04:58` **Checks** GitHub Actions passed on night-shift/fuzzy_search at 89eb209  
`04:58` **SonarQube** PR #4 gate passed, 0 open issues on the pull request (89eb209)  
`04:58` **SonarQube** pull request gate passed, 0 open issues on night-shift/fuzzy_search at 89eb209 (0 fix rounds) (PR #4: https://github.com/afreenorbit/night-shift/pull/4)  
`04:58` **Gatekeeper** The change may be merged into main as the GitHub Actions and SonarQube quality gate have both passed. There are no open issues requiring attention.  
`04:58` **Merger** merged `fuzzy_search` into main as 9b00ccd (PR #4: https://github.com/afreenorbit/night-shift/pull/4)  
`04:58` **Reviewer** The `fuzzy_search` flag has been retired. The build process was successful, and there were no reported failures during the sonar analysis or the merge process.  
`04:58` **Supervisor** `fuzzy_search` finished: merged  
`04:58` **Supervisor** `fuzzy_search` is merged (9b00ccd on main) (PR #4: https://github.com/afreenorbit/night-shift/pull/4)  
`04:58` **Supervisor** check 17: nothing new; 4 waiting for approval; main gate passed  
`05:08` **Supervisor** check 18: nothing new; 4 waiting for approval; main gate passed  
`05:18` **Supervisor** check 19: nothing new; 4 waiting for approval; main gate passed  
`05:28` **Supervisor** check 20: nothing new; 4 waiting for approval; main gate passed  
`05:38` **Supervisor** check 21: nothing new; 4 waiting for approval; main gate passed  
`05:48` **Supervisor** check 22: queued `free_shipping_threshold` (keep on); 3 waiting for approval; main gate passed  
`05:48` **Supervisor** starting `free_shipping_threshold` (keep on)  
`05:48` **Scout** found 3 mentions of `free_shipping_threshold` in 2 files  
`05:48` **Scout** Tirion, retirement brief for `free_shipping_threshold` (State: ON): - Files: `sample-app/src/shipping.mjs` and `sample-app/test/shipping.test.mjs`. - `shipping.mjs`: The condition `isEnabled("free_shipping_threshold") && subtotalCents > FREE_SHIPPING_OVER_CENTS` is now permanently true for the flag part. Remove the flag check; keep only the `subtotalCents > FREE_SHIPPING_OVER_CENTS` logic. - `shi…  
`05:48` **Supervisor** opened worktree on night-shift/free_shipping_threshold  
`05:51` **Tirion** removed `free_shipping_threshold` in 2 files (round 1, sess_310251c246fe7bf7)  
`05:51` **Checks** scope ok, npm test passed (round 1)  
`05:51` **Tirion** change for `free_shipping_threshold` ready after 1 round (sess_310251c246fe7bf7)  
`05:51` **Supervisor** pushed night-shift/free_shipping_threshold at a82fec7  
`05:51` **Supervisor** pull request #5 for night-shift/free_shipping_threshold: https://github.com/afreenorbit/night-shift/pull/5  
`05:51` **SonarQube** waiting for the analysis of night-shift/free_shipping_threshold at a82fec7 in PR #5 (up to 25 min)  
`05:57` **Checks** GitHub Actions passed on night-shift/free_shipping_threshold at a82fec7  
`05:57` **SonarQube** PR #5 gate passed, 0 open issues on the pull request (a82fec7)  
`05:57` **SonarQube** pull request gate passed, 0 open issues on night-shift/free_shipping_threshold at a82fec7 (0 fix rounds) (PR #5: https://github.com/afreenorbit/night-shift/pull/5)  
`05:57` **Gatekeeper** The change may be merged into main as the GitHub Actions and SonarQube quality gate have both passed. There are no open issues preventing this merge.  
`05:57` **Merger** merged `free_shipping_threshold` into main as 4314da0 (PR #5: https://github.com/afreenorbit/night-shift/pull/5)  
`05:57` **Reviewer** The `free_shipping_threshold` flag has been successfully retired. The build process was completed without any reported failures.  
`05:57` **Supervisor** `free_shipping_threshold` finished: merged  
`05:57` **Supervisor** `free_shipping_threshold` is merged (4314da0 on main) (PR #5: https://github.com/afreenorbit/night-shift/pull/5)  
`05:58` **Supervisor** check 23: nothing new; 3 waiting for approval; main gate passed  
`06:08` **Supervisor** check 24: nothing new; 3 waiting for approval; main gate passed  
`06:18` **Supervisor** check 25: nothing new; 3 waiting for approval; main gate passed  
`06:28` **Supervisor** check 26: nothing new; 3 waiting for approval; main gate passed  
`06:38` **Supervisor** check 27: nothing new; 3 waiting for approval; main gate passed  
`06:48` **Supervisor** check 28: queued `new_email_templates` (keep on); 2 waiting for approval; main gate passed  
`06:48` **Supervisor** starting `new_email_templates` (keep on)  
`06:48` **Scout** found 3 mentions of `new_email_templates` in 2 files  
`06:48` **Scout** Flag: `new_email_templates` (Retired: ON) **File Hits:** * `sample-app/src/notifications.mjs`: Line 14 * `sample-app/test/notifications.test.mjs`: Lines 54-55 **Branch Logic:** * `sample-app/src/notifications.mjs`: The code inside the `if (isEnabled("new_email_templates"))` block survives. **Legacy Tests:** * `sample-app/test/notifications.test.mjs`: The test case labeled "legacy behaviour (flag …  
`06:48` **Supervisor** opened worktree on night-shift/new_email_templates  
`06:52` **Tirion** removed `new_email_templates` in 2 files (round 1, sess_8127e452ac7aa320)  
`06:52` **Checks** scope ok, npm test passed (round 1)  
`06:52` **Tirion** change for `new_email_templates` ready after 1 round (sess_8127e452ac7aa320)  
`06:52` **Supervisor** pushed night-shift/new_email_templates at a654deb  
`06:52` **Supervisor** pull request #6 for night-shift/new_email_templates: https://github.com/afreenorbit/night-shift/pull/6  
`06:52` **SonarQube** waiting for the analysis of night-shift/new_email_templates at a654deb in PR #6 (up to 25 min)  
`06:58` **Checks** GitHub Actions passed on night-shift/new_email_templates at a654deb  
`06:58` **SonarQube** PR #6 gate passed, 0 open issues on the pull request (a654deb)  
`06:58` **SonarQube** pull request gate passed, 0 open issues on night-shift/new_email_templates at a654deb (0 fix rounds) (PR #6: https://github.com/afreenorbit/night-shift/pull/6)  
`06:58` **Gatekeeper** The change may be merged into main as the GitHub Actions passed and the SonarQube quality gate is satisfied. There are no open issues requiring attention.  
`06:58` **Merger** merged `new_email_templates` into main as 171d597 (PR #6: https://github.com/afreenorbit/night-shift/pull/6)  
`06:58` **Reviewer** The `new_email_templates` flag has been successfully retired. The build passed all checks with no reported failures, and the associated pull request has been merged.  
`06:58` **Supervisor** `new_email_templates` finished: merged  
`06:58` **Supervisor** `new_email_templates` is merged (171d597 on main) (PR #6: https://github.com/afreenorbit/night-shift/pull/6)  
`06:58` **Supervisor** check 29: nothing new; 2 waiting for approval; main gate passed  
`07:08` **Supervisor** check 30: nothing new; 2 waiting for approval; main gate passed  
`07:18` **Supervisor** check 31: nothing new; 2 waiting for approval; main gate passed  
`07:28` **Supervisor** check 32: nothing new; 2 waiting for approval; main gate passed  
`07:38` **Supervisor** check 33: nothing new; 2 waiting for approval; main gate passed  
`07:48` **Supervisor** check 34: nothing new; 2 waiting for approval; main gate passed  
`07:58` **Supervisor** check 35: nothing new; 2 waiting for approval; main gate passed  
`08:08` **Supervisor** check 36: nothing new; 2 waiting for approval; main gate passed  
`10:00` **Supervisor** final check: nothing new; 2 waiting for approval; main gate passed  
`10:00` **Supervisor** shift over: 5 merged, 0 blocked, 0 failed, 4 skipped, 0 not started; 37 checks, 0 restarts  
