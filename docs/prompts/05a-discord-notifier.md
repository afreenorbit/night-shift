Build only `src/discord.mjs` and `test/discord.test.mjs`. Do not touch any other file. No new dependencies (use global fetch). Injectable so tests never hit the network.

- `createDiscordNotifier({ webhookUrl, fetch = globalThis.fetch, sleep })` returns `{ enabled, post(content) }`. Disabled (post is a no-op returning `{ ok: true, skipped: true }`) when webhookUrl is empty/undefined. Only accept `https://discord.com/api/webhooks/...` or `https://discordapp.com/api/webhooks/...`; anything else throws a TypeError at creation (without echoing the URL).
- `post` sends JSON `{ username: "Night Shift", content }`. Discord's limit is 2000 characters: split longer text into several messages on line boundaries (hard-split a single overlong line). On HTTP 429, wait `retry_after` seconds (from the JSON body) once and retry. Never throw: on failure return `{ ok: false, reason }`. The webhook URL must never appear in any returned reason or thrown message (it is a secret).
- Also export `markdownForDiscord(markdown)`: converts markdown tables into bullet lists (`- col1: v1 · col2: v2`) since Discord does not render tables; leaves other markdown alone.

Tests: disabled without URL, bad URL rejected and not echoed, splitting at 2000, 429 retry once, network error -> ok:false without throwing and without the URL, table conversion.

Working rules: nobody can approve commands. No inline code (`node -e`, `$(...)`, `sh -c`), no env inspection, no git push. Use file tools and plain commands (`node --test test/discord.test.mjs`, `git status`). 
