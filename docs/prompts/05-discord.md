Read docs/design.md, src/shift.mjs, src/morning-report.mjs and src/cli.mjs. Add optional Discord delivery. No new dependencies (use global fetch). Injectable so tests never hit the network.

`src/discord.mjs`:
- `createDiscordNotifier({ webhookUrl, fetch, sleep })` returns `{ post(message), enabled }`. Disabled (all calls are no-ops) when webhookUrl is empty. Only accept `https://discord.com/api/webhooks/...` or `https://discordapp.com/api/webhooks/...` URLs; anything else throws at creation.
- `post` sends `{ username: "Night Shift", content }` (content max 2000 chars; split longer text into several messages on line boundaries). Respect HTTP 429 `retry_after` once. Never throw to the caller: on failure return `{ ok: false, reason }` and let the caller log it. Never log or include the webhook URL anywhere (it is a secret).

Wiring:
- The shift supervisor posts short live updates for: shift started / resumed after a restart (with the flag and step it resumes from), a flag merged (flag, short sha link), a flag blocked or failed (reason), the main gate failing, and shift finished. Keep each to one or two lines, friendly and plain.
- At the end of the shift, post the morning report (the markdown from morning-report.md; Discord renders markdown, but convert tables to bullet lists since Discord does not render tables).
- A failed Discord post is logged once as a Supervisor line ("Discord post failed: <reason>") and never stops the shift.
- CLI reads `DISCORD_WEBHOOK_URL` from the environment. Add it (empty) to `.env.example` and mention it briefly in README.

Tests: notifier disabled when no URL, bad URL rejected, splitting, 429 retry, failure does not throw, URL never appears in returned reasons; supervisor posts on merge/block/restart/finish with a fake notifier.

Working rules: nobody can approve commands. No inline code (`node -e`, `$(...)`, `sh -c`), no env inspection, no git push. Use file tools and plain commands (`npm test`, `node --test <file>`, `git status`, `git diff`). Finish with `npm test` green.
