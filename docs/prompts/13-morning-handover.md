Read src/morning-report.mjs, src/shift.mjs (the end of `runShift`, `morningReportCard`, `notify`), src/discord.mjs, src/flag-workflow.mjs (`FLAG_STEPS`), test/morning-report.test.mjs and the shift tests, plus runs/night-20261221/shift.json and runs/night-20261221/morning-report.md as real examples.

The morning report is what the team reads first, and the hackathon judges it on being clear, useful, honest about what went wrong and fun to read. Reading last night's report (runs/night-20261221/morning-report.md) shows six problems. Fix them all, then add a short handover card at the top.

## Problems in the current report

1. "Needs a human" says "Nothing is waiting for you" even while Discord approval requests are still pending. Pending Discord requests are things waiting for a human. List them there ("`gift_wrap_option`: react ✅ in #night-shift to approve retiring it").
2. "What went wrong" says "build round 1 failed: Tirion ended failed (...)" for flags whose change then passed the scope check, `npm test`, GitHub Actions and the SonarQube gate and was merged. When Tirion exits as failed or incomplete but the round's own checks passed and the change was used, do not call the round failed. Write one line instead: "`<flag>`: Tirion exited <status> (<n> tool calls failed), but its change passed every check and was used." Keep the real failures (scope, tests, Actions, gate, merge) exactly as they are.
3. The heading "Approved in Discord" also lists flags that were not approved. Split it: "Approved in Discord" (approved ones and what happened to them) and the pending ones move to "Needs a human" (point 1). Omit a heading that would be empty.
4. "On shift 7.7 h (02:17 to 10:00)" hid that no checks ran from 08:08 to 10:00. Detect gaps: between consecutive maintenance checks in `state.checks`, a gap longer than 2.5 × `intervalMinutes` is a pause. Report each pause in "What went wrong": "No checks ran from 08:08 to 10:00 (1 h 52 min): the process was paused, for example because the computer slept." In the headline line, also give the active time (shift time minus the pauses), e.g. "On shift 7.7 h (02:17 to 10:00), 5.9 h of it active".
5. The reviewer notes repeat "has been successfully retired" for every flag. Keep a reviewer note only when it adds something beyond the outcome table, which means the flag was blocked, failed, held, needed a SonarQube fix round or had a restart. Drop the "Reviewer notes" heading when no note is left.
6. Restarts should read like a timeline. Today they say "The process stopped and was restarted at 10:38; gift_wrap_option resumed after step build." Use the last log line or event before the restart as the stop time where it is recorded, and the step's position in `FLAG_STEPS`: "10:37: the process stopped. 10:38: picked up again after step 3 of 7 (build) of `gift_wrap_option`, with nothing finished done twice."

## The handover card (new)

At the top of the report, under the `# Morning report: shift <id>` heading and before everything else, add a short card of at most 7 bullet lines, so the reader knows the state in ten seconds. Shape:

```
Good evening. Here is what happened while you were away:

- 5 flags retired, 5 pull requests merged, all checks passed
- 1 change sent back by SonarQube and fixed by Tirion (`legacy_tax_table`, S2871)
- 10:37: the process stopped. 10:38: picked up again after step 3 of 7
- SonarQube quality gate on main: Passed
- Needs you: react ✅ on 2 flags in Discord
```

Rules for the card:
- The greeting follows the local time the report is written: "Good morning" before 12:00, "Good afternoon" from 12:00 to 16:59, "Good evening" from 17:00.
- Only bullets that apply. A shift with nothing merged says so honestly ("Nothing merged tonight: <short reason>"), blocked or failed counts get their own bullet, and pauses (point 4) get one.
- The last bullet is always "Needs you: ..." when anything needs a human (pending Discord approvals, held or blocked pull requests with their links). Otherwise it is "Needs you: nothing. Go get coffee."
- Use the counts and facts already in the state. Do not ask a model to write it.

## Discord

When the shift ends today, it posts a "finished" card and then the whole report squeezed into one card. Change that to:
1. The handover card as its own embed. Its title is "☀️ Morning report: shift <id>", its description is the card's bullets, its colour is green when nothing needs a human and amber otherwise, it has a link to the morning report on GitHub (https://github.com/afreenorbit/night-shift/blob/main/runs/<shift>/morning-report.md, which is where it will live once committed), and its footer is the crew's sign-off.
2. A second "Details" embed with the flags, "What went wrong" and "Needs a human" sections, trimmed to Discord's embed limits as `markdownForDiscord` does today.
Keep the existing "finished" notice only if it adds something the handover card does not; otherwise drop it.

## Tests

Update test/morning-report.test.mjs and the shift tests:
- the card's greeting for 08:00, 14:00 and 23:00;
- pending Discord approvals showing under "Needs you" and "Needs a human";
- a Tirion "incomplete" round whose change merged not listed as a failed build;
- pause detection, and the active hours, from a `state.checks` list with a 112-minute gap;
- reviewer notes dropped for clean merges but kept for a SonarQube fix round;
- the restart timeline line with the step number;
- the two Discord embeds (handover first, colour by "needs you").

Then regenerate nothing under runs/. Committed reports stay as they were written.

Start by reading files with your file tools (read, grep, list); do not use the shell to explore. Use the shell only for `npm test`, `node --test <file>`, `git status` and `git diff`, each as a single plain command with no pipes.

Working rules: nobody can approve commands. Do not open, read or edit any `.env*` file. No inline code or wrapper shells (`node -e`, `--eval`, `$(...)`, `sh -c`, `cmd /c`, `powershell -Command`). No env or git-config inspection, no `git push`, no network calls. Finish with the whole suite green.
