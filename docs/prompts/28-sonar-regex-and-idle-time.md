# Fix SonarQube's finding on pull request 23, and stop drawing waiting time as work

1. SonarQube reported on `src/crew-kit.mjs`, line 102, in `withoutStop`: `javascript:S8786`, "Simplify this regular
   expression to reduce its runtime, as it has super-linear performance due to backtracking." Remove trailing full stops
   without a regular expression. The result must stay the same for every input: no trailing stops, one, several, only
   stops, and an empty string.
2. In `scripts/timeline.mjs`, `laneBlocks` starts each block where the previous one ended. When a job is tried a second
   time ten or more minutes later, the wait between the attempts is drawn as one long "Scout" block, as if the Scout had
   worked for 20 minutes. Real log lines: `18:11` Supervisor "SonarQube janitor: starting `sonar-localhost` ..." comes
   just before the Scout's first line of the second attempt, and the first attempt ends with `17:52` Supervisor
   "`sonar-localhost` finished: failed". Read how the existing lines are written in `src/shift.mjs` and in the tests, and use
   those lines to leave a gap between a finished attempt and the next start. Do not guess from the length of a gap.
   Lanes with a single attempt, and records without such lines, must render exactly as they do now. Correct the footer
   sentence about how blocks are drawn if it is no longer exact.

Add tests for both next to the existing ones. Run only `node --test test/timeline.test.mjs` and
`node --test test/janitor-workflow.test.mjs`. Do not run npm or git, do not touch `.env*`, and change nothing outside
`src/crew-kit.mjs`, `scripts/timeline.mjs` and `test/`.
