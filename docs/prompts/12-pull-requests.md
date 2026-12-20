Read docs/design.md, src/crew-kit.mjs, src/crew-deps.mjs, src/github-checks.mjs, src/sonar.mjs, src/git-workspace.mjs, src/flag-workflow.mjs, src/janitor-workflow.mjs, src/morning-report.mjs, src/discord.mjs, src/cli.mjs, scripts/plug-test.mjs, scripts/plug-test/*, and the tests.

What we learned on the first real shifts: SonarQube Cloud's free plan refuses analyses of any branch except main ("Organization is not allowed to access data from non main branches"), so `waitForBranchAnalysis` never sees the crew's night-shift/<flag> branches. It does analyse pull requests: PR #1 (night-shift/old_checkout_flow into main) got a passing Quality Gate, readable without a token at `GET https://sonarcloud.io/api/qualitygates/project_status?projectKey=<key>&pullRequest=<n>`, issues at `api/issues/search?componentKeys=<key>&pullRequest=<n>&resolved=false`, and analyses via `api/ce/component?component=<key>&pullRequest=<n>` or by polling project_status until it stops returning an error. CI (.github/workflows/quality.yml) already scans pull requests from night-shift/** branches.

Change the crew to work through pull requests:

1. New `src/github-pulls.mjs` using GitHub's REST API with the token from `GITHUB_TOKEN` (required for the real crew; the CLI fails at start with a clear message if it is missing; never log or print it): `findOrOpenPullRequest({ owner, repo, head, base, title, body })` (reuse an open PR for the same head branch, e.g. PR #1 already exists for night-shift/old_checkout_flow), `mergePullRequest({ number, sha, method: "squash", title, message })` (pass `sha` so GitHub refuses if the head moved), `closePullRequest`, `commentOnPullRequest`. Handle 403/429 rate limits like github-checks.mjs. Inject `fetch`/`sleep` for tests.

2. Publish step: after pushing the branch, open or reuse the PR (title "Retire feature flag <flag>", body: the Scout brief summary, what Tirion changed, the Tirion session id, and "Opened by the Night Shift crew"). Then wait for (a) GitHub Actions on the PR head sha and (b) the SonarQube PR analysis of that sha (`waitForPullRequestAnalysis` in src/sonar.mjs; compare the analysed revision with the head sha where the API exposes it). Keep the CI-first early stop and the fix rounds (push fixes to the same branch; the PR updates itself).

3. Gatekeeper and merge: the gate is the PR's Quality Gate plus PR issues. The merge step merges the PR through the API (squash, with the head sha) only when CI passed AND the PR gate passed AND a fresh re-read of the PR gate still passes; then it updates the local main from origin. When held, it leaves the PR open and comments on it with the reason (once). Remove direct `git push` to main from the merge path entirely. Keep main's gate check after merging (the existing "main gate passed" logic).

4. Janitor workflow: same PR flow for its branches.

5. Logs, Discord cards, morning report and timeline: show the PR number and link (https://github.com/<owner>/<repo>/pull/<n>) for every flag; the morning report lists each PR with its gate result and whether it merged.

6. Plug test (scripts/plug-test.mjs) and fake crew: fake the GitHub PR API too, so the plug test and npm test stay offline.

7. Update docs/design.md and README.md (how the gate works now, GITHUB_TOKEN with Contents + Pull requests read/write on this repository only, and why: free SonarQube Cloud analyses main and pull requests only). Add GITHUB_TOKEN= to the documented environment variables in README (do not touch .env files).

Tests with fakes for everything (no network).

Start by reading files with your file tools (read, grep, list); do not use the shell to explore. Use the shell only for `npm test`, `node --test <file>`, `git status` and `git diff`, each as a single plain command with no pipes.

Working rules: nobody can approve commands. Do not open, read or edit any `.env*` file. No inline code or wrapper shells (`node -e`, `--eval`, `$(...)`, `sh -c`, `cmd /c`, `powershell -Command`). No env or git-config inspection, no `git push`, no network calls. `git push` to temporary bare repos in tests may fail in your sandbox; do not debug that. Finish with the suite green except tests that need git push in your sandbox.
