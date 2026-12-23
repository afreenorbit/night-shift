# The six six-hour runs

Two overnight and four by day or evening, 20 to 23 Dec 2026. Nobody guided the crew during a run. **57 pull requests merged, 47 of them on two real apps we did not write.** [Demo video, 2:45](https://youtu.be/QjWPg_qqIbY)

| | When (IST) | Worked on | Result | Read it |
|---|---|---|---|---|
| **6** ☀️ | 23 Dec 14:19 → 20:19 | Bigger real app again: [probate-frontend](https://github.com/afreenorbit/probate-frontend) | **20 merged**, 1 held for a person, 2 failed | [run log](realapp2-20261223/shift-log.md) · [morning report](realapp2-20261223/morning-report.md) · [what happened](../docs/runs.md#run-6-realapp2-20261223-on-the-bigger-real-app) · [pull requests](https://github.com/afreenorbit/probate-frontend/pulls?q=is%3Apr+is%3Amerged+merged%3A2026-12-23T08%3A49%3A00Z..2026-12-23T14%3A50%3A00Z) · [screenshots](../docs/screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/) |
| **5** 🌙 | 22 Dec 23:42 → 23 Dec 07:57 | Bigger real app: [probate-frontend](https://github.com/afreenorbit/probate-frontend) | **20 merged**, 1 failed | [run log](bigapp-20261222/shift-log.md) · [morning report](bigapp-20261222/morning-report.md) · [timeline](../docs/screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/255-bigapp-timeline-final.png) · [pull requests](https://github.com/afreenorbit/probate-frontend/pulls?q=is%3Apr+is%3Amerged) · [screenshots](../docs/screenshots/run-5_22-Dec_2342-0757_overnight_bigger-real-app/) |
| **4** ☀️ | 22 Dec 17:40 → 23:40 | Real app: [probate-caveats-frontend](https://github.com/afreenorbit/probate-caveats-frontend) | **7 merged**, 1 failed | [run log](realnight-20261222/shift-log.md) · [morning report](realnight-20261222/morning-report.md) · [timeline](../docs/screenshots/run-4_22-Dec_1740-2340_evening_real-app/153-realnight-timeline-final.png) · [pull requests](https://github.com/afreenorbit/probate-caveats-frontend/pulls?q=is%3Apr+is%3Amerged) · [screenshots](../docs/screenshots/run-4_22-Dec_1740-2340_evening_real-app/) |
| **3** ☀️ | 21 Dec 17:27 → 23:27 | Our sample shop | **5 merged**, 0 failed | [run log](evening-20261221/shift-log.md) · [morning report](evening-20261221/morning-report.md) · [what happened](../docs/runs.md#the-evening-run-evening-20261221-6-hours-unattended) · [screenshots](../docs/screenshots/run-3_21-Dec_1727-2327_evening_sample-shop/) |
| **2** 🌙 | 21 Dec 02:17 → 10:00 | Our sample shop | **5 merged**, 0 failed | [run log](night-20261221/shift-log.md) · [morning report](night-20261221/morning-report.md) · [what happened](../docs/runs.md#the-overnight-shift-night-20261221) · [screenshots](../docs/screenshots/run-2_21-Dec_0217-1000_overnight_sample-shop/) |
| **1** ☀️ | 20 Dec 18:54 → 21 Dec 00:54 | Our sample shop, first version | 25 checks, 1 change verified | [what happened](unattended-20261220/README.md) · [run log](unattended-20261220/unattended-run.jsonl) |

🌙 overnight · ☀️ day or evening

What to know when you read them:

- **Run 6** was killed once on purpose, at 14:20, and carried on. At 17:39 it saw that SonarQube had failed `main` and started nothing new. [A first start at 13:18](realapp-20261223/shift-log.md) was stopped after 51 minutes, because it had found a bug in the crew. We do not count it as a run.
- **Run 5** was paused from 00:34 to 01:52, because our Claude plan had almost run out. It carried on from its saved step. At 03:34 SonarQube failed the main branch, so the crew started nothing new and said so in Discord.
- **Run 2** has a gap from 08:08 to 10:00, when the laptop was asleep.
- **Run 1** came before the crew used pull requests, so nothing was merged.
- In runs 4, 5 and 6, one failed job was the same: a private key file that Tirion is not allowed to edit.
- The two real apps are our forks of UK courts services. We are not affiliated with HMCTS, and we approved the flags ourselves.

## Pull the plug

| Test | What we did | Log |
|---|---|---|
| Live, during run 6 (23 Dec, 14:20) | Killed the crew while Tirion had 9 files half changed. It went back to the same flag | [log](realapp2-20261223/shift-log.md) · [terminal](../docs/screenshots/run-6_23-Dec_1419-2019_evening_bigger-real-app/293-terminal-killed-mid-edit-and-back.png) |
| Live, in the first start of run 6 (23 Dec) | Killed it twice: while Tirion was editing, and while it waited for SonarQube | [log](realapp-20261223/shift-log.md) |
| Live, on the bigger real app (23 Dec) | Force-stopped the crew three times during one real flag. It merged once, in [one pull request](https://github.com/afreenorbit/probate-frontend/pull/26) | [kill times](plug-bigapp-20261223/kills.log) · [log](plug-bigapp-20261223/shift-log.md) · [screenshots](../docs/screenshots/pull-the-plug_23-Dec_0818-0832_bigger-real-app/) |
| Live, on the sample shop (22 Dec) | Force-stopped it at three different steps | [log](livekill-20261222/shift-log.md) · [screenshots](../docs/screenshots/pull-the-plug_22-Dec_sample-shop/) |
| Live, on the sample shop (21 Dec) | Force-stopped it while it waited for SonarQube | [log](plug-20261221/shift-log.md) · [screenshots](../docs/screenshots/pull-the-plug_21-Dec_1032-1132_sample-shop/) |
| Offline, with stand-in services | Killed it in the middle of a repair. It dropped the half-made repair and merged only the whole one | [output](plug-during-repair-20261223/output.txt) |
| Offline, with stand-in services | Force-stopped it after each of its nine steps: nine passes | [output](plug-every-step-20261221/) |

The other folders here are shorter test shifts.
