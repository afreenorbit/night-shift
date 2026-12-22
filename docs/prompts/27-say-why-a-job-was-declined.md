# When Tirion declines a job, say why

On a real app, SonarQube asked for a private key to be removed (`secrets:S6706`). Tirion's permission rules denied the edit
in some sessions, and in others Tirion stopped by itself and explained what a person has to do. Both are the right
outcome, but the log, the Discord card and the morning report only say "no files changed" and "no tirion summary line
(failed, exit code 1)". The person reading them in the morning cannot tell why.

What Tirion prints (real output, shortened). It stopped by itself, exit code 0. stdout:

    I made no change. The S6706 issue can't be fixed within the rules you set, so `app/resources/localhost-ssl/localhost.key` is still in place. I didn't run the mocha suite, because nothing changed.

    - **Why deleting it breaks the app:** `app.js` (lines 255–262) loads that file ...

An edit was denied, exit code 1. stdout is empty, stderr:

    tirion: session sess_939d1292762e7e89
    tool: grep, ssl|https
    permission: apply_patch, denied under fail-on-ask: Editing this protected content needs approval for this exact edit and its destinations.
    permission: denied once: the selected --prompt-permission-mode denied this request; choose allow-and-record or auto-approve-ask ...
    tirion: cancelled after 22s, 8 tool calls, 2 files, claude-sonnet-5-5, 90,433 input and 1,374 output tokens, $0.06, session sess_939d1292762e7e89

Read `src/tirion-worker.mjs`, `src/crew-kit.mjs`, `src/flag-workflow.mjs`, `src/janitor-workflow.mjs`, `src/morning-report.mjs`,
`src/shift.mjs` (how a finished job is reported) and their tests. Then:

1. `parseTirionOutput` also accepts `tirion: cancelled ...` as the summary line, and returns the denials: the tool and the
   reason of each `permission: <tool>, denied under fail-on-ask: <reason>` line, without duplicates, at most 5.
2. `runTirion` returns `denials` and `answer`: Tirion's closing message (stdout), trimmed and capped at 1500 characters.
   `tirionRound` keeps both in the round's history. An old record without them must still work everywhere.
3. When a build fails because no file was changed in any round, the build result gets a `declined` text, one plain sentence
   or two: if an edit was denied, `Tirion's permission rules denied the edit: <reason>`; and if a round ended with an answer,
   `Tirion explained: <first paragraph of the answer, on one line, at most 300 characters>`. Both when both happened. Never
   guess: with neither, there is no `declined` and everything reads as it does now. A failed test run or a scope problem
   other than "no files changed" is not a decline.
4. `needsHumanReason` (so the Discord card too), the morning report's "what went wrong" and "needs you" parts, and the
   step's line in the shift log use `declined` when it is there. Keep the job's state `failed` and keep every guard as it
   is: a declined job is still never published or merged, and the second attempt still happens.
5. Text from Tirion is untrusted: use the escaping and one-line helpers that these files already use for such text.

6. In `scripts/timeline.mjs`, the state badge under a lane's name stretches across the whole column. Make it as wide as its
   text (CSS only).

Add tests next to the existing ones for each point, using the two outputs above, including an old record. Run the affected
test files with `node --test test/<name>.test.mjs`, then all of them with `node --test test/*.test.mjs`. Do not run npm or
git, do not touch `.env*`, and change nothing outside `src/`, `test/` and `scripts/timeline.mjs`.
