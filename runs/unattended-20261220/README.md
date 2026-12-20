# Six-hour unattended run, 20–21 December 2026

The first unattended run of the Night Shift crew: 6 hours to the second (13:24:04Z → 19:24:04Z, 18:54 → 00:54 IST), no human input.

- **Code:** commit `dc5331e`, an earlier version of the crew, before pull requests, Discord and the janitor. Omega agents and Tirion ran on Groq.
- **Target:** the checked-in flag snapshot and a disposable checkout of the sample app.
- **What happened:** 25 Omega maintenance checks, one every 15 minutes. At check 1 the crew picked `old_checkout_flow`, Tirion patched it and the patch was verified (`patch_workflow_finished`). The other 24 checks found that candidate already done and nothing else eligible, and said so (`no_patch_required`). No errors.
- **Files:** `unattended-run.jsonl` is the timestamped log written as the run went, `summary.json` the result, and `restart-evidence.md` the earlier restart (pull-the-plug) check.

Later runs of the current crew (pull requests gated by SonarQube, Discord approvals, morning report) are in their own folders under `runs/`.
