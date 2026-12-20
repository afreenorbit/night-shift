# Demo video script (target 2:50)

Record at 1080p. Keep the terminal font large. Speak over the shots; captions in brackets are on-screen text.

| Time | Shot | Say |
|---|---|---|
| 0:00–0:15 | Discord channel with the morning report post, then the `#night-shift` history scrolling | "Every morning our team gets this. Overnight, a crew of agents removed retired feature flags from our storefront, and SonarQube had to approve every change before it reached main." |
| 0:15–0:35 | `sample-app/flags/approvals.json`, then a flag check in `sample-app/src/pricing.mjs` | "The chore: when a product owner approves retiring a flag, the dead branch stays in the code. Night Shift cleans it up while we sleep." [Real chore: flag debt] |
| 0:35–1:00 | `docs/tirion-sessions.md`, a `docs/prompts/*.md` file, a Tirion session in the terminal writing code | "The crew itself was built with Tirion. Every module came from these prompts; the session log, including the runs that stopped, is in the repo." [Built with Tirion] |
| 1:00–1:35 | `runs/<shift>/timeline.html` lane for one flag: Scout → Tirion → Checks → SonarQube → Gatekeeper → Merge; then the SonarQube Cloud branch page for `night-shift/<flag>` | "On Omega, the Scout writes a brief, Tirion runs as a worker on its own branch, local checks run, then the branch is scanned by SonarQube. Only a passing gate gets merged. If SonarQube finds issues, they go back to Tirion." [Nothing reaches main without SonarQube] |
| 1:35–1:55 | A janitor job in the timeline; SonarQube issue list before/after | "When no flags are due, the crew reads open SonarQube issues on main and fixes them through the same gate." |
| 1:55–2:30 | Terminal: `npm run plug-test` — the kill, the restart, PASS. Then the real shift log line "process stopped earlier; resuming … from step …" | "Pull the plug: we kill the worker mid-job. Restart the same command and it continues from the next step. Finished steps never run twice." [Pull-the-plug test] |
| 2:30–2:50 | `runs/<shift>/shift-log.md` scrolled over six hours, `morning-report.md` "What went wrong" | "Six hours unattended, every step logged, and a morning report that is honest about what failed. Night Shift: Tirion makes the code right, Omega keeps the work going." |

Checklist before recording: the six-hour run is finished and committed, the SonarQube main gate is green, the timeline is generated, the plug-test passes on a clean clone.
