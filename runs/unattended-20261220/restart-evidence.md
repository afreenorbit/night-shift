# Flag Cleanup Night Shift restart test

On December 20, 2026, Omega selected `old_checkout_flow` from the demo snapshot. Tirion generated a patch that removes the flag check and preserves the checkout review route. The first worker was killed after the patch was saved. A new worker resumed at verification, passed the checkout test and wrote the morning report.

The test observed one patch preparation and two verification starts. The saved patch's modification time stayed the same across the restart.

| Time (IST) | Event |
| --- | --- |
| 14:21:10 | Omega Scout began reviewing the selected flag |
| 14:21:12 | Tirion patch preparation started |
| 14:21:26 | First worker reached verification after saving the patch |
| 14:21:39 | Replacement worker resumed verification from disk |
| 14:21:40 | Omega Reviewer began summarising the observed checks |
| 14:21:41 | Workflow finished |

SonarQube Cloud reported a passing gate on `main`. The disposable patch passed its checkout test and awaits a separate SonarQube analysis. The input was a sample snapshot. This was a short restart test. The six-hour unattended run still needs its own log.

[Source repo and demo commands](https://github.com/afreenorbit/night-shift) · [SonarQube Cloud project](https://sonarcloud.io/summary/overall?id=afreenorbit_night-shift&branch=main)
