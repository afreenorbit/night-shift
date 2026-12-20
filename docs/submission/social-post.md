# Social post drafts

Post before the deadline (Wed 23 Dec, 11:59 PM IST), with the demo video or a screenshot of the Discord morning report. Replace the links.

## X

Built Night Shift for #NightShiftHackathon 🌙

A crew of agents on @FutureAGI's Omega removes retired feature flags overnight. Tirion writes every change, and nothing reaches main until SonarQube passes it.

6 hours unattended, killed mid-job, picked up where it stopped.

Repo: <link>
Demo: <link>

@WeMakeDevs @SonarSource

## LinkedIn

Feature flags are great until they're retired and the dead code stays behind.

For the WeMakeDevs Night Shift hackathon I built a crew of agents that cleans that up overnight:
• a Scout agent (Omega) finds every use of an approved flag
• Tirion removes it on its own branch
• SonarQube Cloud scans the branch, and failing results go back to Tirion
• only a passing quality gate gets merged to main
• when no flags are due, the crew fixes open SonarQube issues instead

It ran 6 hours unattended, survived being killed mid-job, and posts an honest morning report to our Discord, including what went wrong.

Built with Tirion, running on Omega, gated by SonarQube.

Repo: <link> · Demo: <link>

#NightShiftHackathon #WeMakeDevs #SonarQube #AIagents
