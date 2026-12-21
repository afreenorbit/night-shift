# Evidence index

Paste-ready links for the submission form, up to 10 per field, every one public. Screenshots are from the real
pages (GitHub, SonarQube Cloud, Discord cropped to the card) on 21 Dec 2026. Planted issues are marked in
[seeded-sonar-issues.md](seeded-sonar-issues.md).

## Run log (6 hours unattended)

1. https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/shift-log.md  
   The judged run: 17:27 to 23:27 IST, 21 Dec 2026, one line per event
2. https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/shift-log.jsonl  
   The same events, machine-readable
3. https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/shift.json  
   Run state: every check's timestamp, flags, restarts
4. https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/morning-report.md  
   The report written at the end
5. https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/dashboard.html  
   Dashboard: 5 merged, 0 failed, 37 checks, 0 restarts, 6.0 active hours
6. https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/shift-log.md  
   Overnight run 02:17 to 10:00, with a disclosed laptop sleep
7. https://github.com/afreenorbit/night-shift/blob/main/runs/plug-20261221/shift-log.md  
   Pull-the-plug run: hard kill and resume
8. https://github.com/afreenorbit/night-shift/blob/main/runs/plug-every-step-20261221  
   Kill at every one of the 9 step boundaries
9. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/65-evening-dashboard.png  
   Dashboard screenshot
10. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/60-discord-evening-handover-card.png  
   Discord handover card at 23:27

## Tirion and SonarQube, found and fixed

1. https://github.com/afreenorbit/night-shift/pull/14  
   PR #14: SonarQube rejected (S2871), Tirion fix round, merged
2. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/40-github-pr14-sonar-rejected.png  
   Quality Gate failed, captured live at 21:35
3. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/43-sonar-pr14-issue-code.png  
   SonarQube points at the text sort
4. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/48-github-pr14-fix-commit.png  
   The fix round: rule satisfied, bug kept
5. https://github.com/afreenorbit/night-shift/pull/16  
   PR #16: our review caught it; fixed by value through its own gate
6. https://github.com/afreenorbit/night-shift/commit/c6e4ae6  
   Fix rounds hardened: fix the defect, never the test
7. https://github.com/afreenorbit/night-shift/pull/9  
   PR #9: seeded S2871 rejected and fixed (plug run)
8. https://github.com/afreenorbit/night-shift/blob/main/docs/tirion-sessions.md  
   Every Tirion session, including failures
9. https://github.com/afreenorbit/night-shift/tree/main/docs/prompts  
   Every prompt Tirion built the crew from
10. https://sonarcloud.io/summary/overall?id=afreenorbit_night-shift&branch=main  
   SonarQube Cloud: main

## Omega: roles, hand-offs, resume

1. https://github.com/afreenorbit/night-shift#the-crew  
   The crew's roles as Omega nodes
2. https://github.com/afreenorbit/night-shift/blob/main/src/flag-workflow.mjs  
   The checkpointed per-flag workflow
3. https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/flags/loyalty_tiers_v1/events.jsonl  
   Per-step hand-offs for one flag, including the fix round
4. https://github.com/afreenorbit/night-shift#sonarqube-says-no-the-plug-gets-pulled-plug-20261221  
   Pull the plug, live
5. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/12-terminal-pull-the-plug.png  
   The kill and the resume
6. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/14-timeline-plug-shift.png  
   Timeline with the restart marker
7. https://github.com/afreenorbit/night-shift/blob/main/docs/merge-guards.md  
   Guards, and the kill-at-every-step test
8. https://github.com/afreenorbit/night-shift/blob/main/scripts/plug-test.mjs  
   The plug test itself

## Pull requests the crew opened and merged tonight

1. https://github.com/afreenorbit/night-shift/pull/11  
   #11 order_notes_long
2. https://github.com/afreenorbit/night-shift/pull/12  
   #12 legacy_coupon_format
3. https://github.com/afreenorbit/night-shift/pull/13  
   #13 winter_banner_2025
4. https://github.com/afreenorbit/night-shift/pull/14  
   #14 loyalty_tiers_v1 (SonarQube rejection and fix round)
5. https://github.com/afreenorbit/night-shift/pull/15  
   #15 saved_cart_30d
6. https://github.com/afreenorbit/night-shift/pull/16  
   #16 the follow-up fix
7. https://github.com/afreenorbit/night-shift/pull/10  
   #10 approved by a ✅ in Discord
8. https://github.com/afreenorbit/night-shift/pulls?q=is%3Apr+is%3Aclosed  
   All closed pull requests
9. https://github.com/afreenorbit/night-shift/actions  
   GitHub Actions: every run
10. https://sonarcloud.io/project/pull_requests_list?id=afreenorbit_night-shift  
   SonarQube: every pull request analysis

## Best morning report

1. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/60-discord-evening-handover-card.png  
   Discord handover card
2. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/63-discord-evening-report-pack.png  
   Discord: comic and voice note
3. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/62-discord-evening-what-went-wrong.png  
   Discord: what went wrong
4. https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/digest.html  
   Email digest, every change linked
5. https://htmlpreview.github.io/?https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/dashboard.html  
   One-page dashboard
6. https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/voice-note.mp3  
   Voice note read by the crew
7. https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/report/comic.png  
   Comic-strip recap
8. https://github.com/afreenorbit/night-shift/blob/main/runs/evening-20261221/morning-report.md  
   Markdown report
9. https://github.com/afreenorbit/night-shift/blob/main/runs/night-20261221/morning-report.md  
   A real morning one (10:00) that admits a 1 h 52 min stall
10. https://github.com/afreenorbit/night-shift#the-morning-report-five-ways  
   All five formats, explained

## Would a team leave it running

1. https://github.com/afreenorbit/night-shift/blob/main/docs/scorecard.md  
   Every criterion mapped to evidence
2. https://github.com/afreenorbit/night-shift/blob/main/docs/merge-guards.md  
   Behaviour guard, risk holds, recheck on latest main
3. https://github.com/afreenorbit/night-shift/blob/main/night-shift.config.json  
   Explicit scope and review rules
4. https://github.com/afreenorbit/night-shift/blob/main/docs/screenshots/23-discord-approval-to-merge.png  
   A ✅ in Discord, then the crew's merge reply
5. https://github.com/afreenorbit/night-shift/pull/4  
   PR #4: the regression the behaviour guard now catches
6. https://github.com/afreenorbit/night-shift/blob/main/docs/seeded-sonar-issues.md  
   What was planted on purpose, and how

## Every screenshot

- [01-sonar-main-gate-failed.png](screenshots/01-sonar-main-gate-failed.png)
- [02-sonar-main-issues.png](screenshots/02-sonar-main-issues.png)
- [03-sonar-main-gate-passed.png](screenshots/03-sonar-main-gate-passed.png)
- [04-sonar-pr1-gate-passed.png](screenshots/04-sonar-pr1-gate-passed.png)
- [05-github-pr1-checks.png](screenshots/05-github-pr1-checks.png)
- [06-github-pr1-merged-by-crew.png](screenshots/06-github-pr1-merged-by-crew.png)
- [07-github-overnight-prs.png](screenshots/07-github-overnight-prs.png)
- [08-github-pr6-sonar-comment.png](screenshots/08-github-pr6-sonar-comment.png)
- [09-sonar-main-after-overnight.png](screenshots/09-sonar-main-after-overnight.png)
- [10-github-actions-overnight.png](screenshots/10-github-actions-overnight.png)
- [11-sonar-pull-requests.png](screenshots/11-sonar-pull-requests.png)
- [12-terminal-pull-the-plug.png](screenshots/12-terminal-pull-the-plug.png)
- [13-github-pr9-sonar-rejected-then-fixed.png](screenshots/13-github-pr9-sonar-rejected-then-fixed.png)
- [14-timeline-plug-shift.png](screenshots/14-timeline-plug-shift.png)
- [15-timeline-overnight-shift.png](screenshots/15-timeline-overnight-shift.png)
- [16-github-pr9-fix-commit.png](screenshots/16-github-pr9-fix-commit.png)
- [17-sonar-pr9-issue-fixed.png](screenshots/17-sonar-pr9-issue-fixed.png)
- [18-morning-report-github.png](screenshots/18-morning-report-github.png)
- [19-sonar-s8786-fixed-by-tirion.png](screenshots/19-sonar-s8786-fixed-by-tirion.png)
- [20-report-dashboard.png](screenshots/20-report-dashboard.png)
- [21-report-email-digest.png](screenshots/21-report-email-digest.png)
- [22-report-comic.png](screenshots/22-report-comic.png)
- [23-discord-approval-to-merge.png](screenshots/23-discord-approval-to-merge.png)
- [24-github-pr10-merged-by-crew.png](screenshots/24-github-pr10-merged-by-crew.png)
- [25-github-actions-pr10.png](screenshots/25-github-actions-pr10.png)
- [26-discord-handover-card.png](screenshots/26-discord-handover-card.png)
- [27-github-pr11-merged-by-crew.png](screenshots/27-github-pr11-merged-by-crew.png)
- [28-github-actions-pr11.png](screenshots/28-github-actions-pr11.png)
- [29-github-pr11-diff.png](screenshots/29-github-pr11-diff.png)
- [30-discord-pr11-merged.png](screenshots/30-discord-pr11-merged.png)
- [31-github-pr12-merged-by-crew.png](screenshots/31-github-pr12-merged-by-crew.png)
- [32-github-actions-pr12.png](screenshots/32-github-actions-pr12.png)
- [33-github-pr12-diff.png](screenshots/33-github-pr12-diff.png)
- [34-discord-pr12-merged.png](screenshots/34-discord-pr12-merged.png)
- [35-github-pr13-merged-by-crew.png](screenshots/35-github-pr13-merged-by-crew.png)
- [36-github-actions-pr13.png](screenshots/36-github-actions-pr13.png)
- [37-github-pr13-diff.png](screenshots/37-github-pr13-diff.png)
- [38-discord-pr13-merged.png](screenshots/38-discord-pr13-merged.png)
- [40-github-pr14-sonar-rejected.png](screenshots/40-github-pr14-sonar-rejected.png)
- [41-sonar-pr14-issues-found.png](screenshots/41-sonar-pr14-issues-found.png)
- [42-sonar-pr14-gate-failed.png](screenshots/42-sonar-pr14-gate-failed.png)
- [43-sonar-pr14-issue-code.png](screenshots/43-sonar-pr14-issue-code.png)
- [44-github-pr14-first-attempt-commit.png](screenshots/44-github-pr14-first-attempt-commit.png)
- [45-github-pr14-merged-by-crew.png](screenshots/45-github-pr14-merged-by-crew.png)
- [46-github-actions-pr14.png](screenshots/46-github-actions-pr14.png)
- [47-github-pr14-diff.png](screenshots/47-github-pr14-diff.png)
- [48-github-pr14-fix-commit.png](screenshots/48-github-pr14-fix-commit.png)
- [49-sonar-pr14-gate-passed.png](screenshots/49-sonar-pr14-gate-passed.png)
- [50-sonar-pr14-issue-fixed.png](screenshots/50-sonar-pr14-issue-fixed.png)
- [51-discord-pr14-merged.png](screenshots/51-discord-pr14-merged.png)
- [52-github-pr15-merged-by-crew.png](screenshots/52-github-pr15-merged-by-crew.png)
- [53-github-actions-pr15.png](screenshots/53-github-actions-pr15.png)
- [54-github-pr15-diff.png](screenshots/54-github-pr15-diff.png)
- [55-discord-pr15-merged.png](screenshots/55-discord-pr15-merged.png)
- [60-discord-evening-handover-card.png](screenshots/60-discord-evening-handover-card.png)
- [61-discord-evening-details-flags.png](screenshots/61-discord-evening-details-flags.png)
- [62-discord-evening-what-went-wrong.png](screenshots/62-discord-evening-what-went-wrong.png)
- [63-discord-evening-report-pack.png](screenshots/63-discord-evening-report-pack.png)
- [64-discord-evening-report-files.png](screenshots/64-discord-evening-report-files.png)
- [65-evening-dashboard.png](screenshots/65-evening-dashboard.png)
- [66-evening-email-digest.png](screenshots/66-evening-email-digest.png)
- [67-evening-comic.png](screenshots/67-evening-comic.png)
- [68-github-pr16-loyalty-fixed-properly.png](screenshots/68-github-pr16-loyalty-fixed-properly.png)
- [69-github-pr16-diff.png](screenshots/69-github-pr16-diff.png)
