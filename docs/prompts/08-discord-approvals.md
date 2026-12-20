Read docs/design.md, src/discord.mjs, src/shift.mjs, src/flag-plan.mjs, src/morning-report.mjs, sample-app/flags/approvals.json and their tests.

## A. Approve retirements from Discord
Product owners approve a flag retirement by reacting ✅ in the team's Discord channel, so nobody edits JSON.

- `src/discord-approvals.mjs`, using Discord's REST API v10 only (no gateway, no new dependencies, global fetch, injectable for tests). Auth header `Bot <token>`; never log or return the token.
  - `findRetirementCandidates(approvals)`: flags that are boolean, NOT yet approved, agree across all environments with zero overrides, and are not `guildgate_` flags.
  - `requestApproval({ token, channelId, flag, keep, files })`: posts one message (an embed: title "Retire `<flag>`?", fields: kept behaviour, files that use it, "React ✅ to approve tonight's cleanup. Only listed approvers count.") and adds the ✅ reaction itself. Returns the message id.
  - `readApproval({ token, channelId, messageId, approverIds })`: `GET /channels/{c}/messages/{m}/reactions/%E2%9C%85` and returns `{ approved, approvedBy }` only if a user in approverIds (not the bot) reacted. Handle 429 with retry_after once; never throw on HTTP errors (return `{ approved: false, error }`).
- State: approval requests and results live in `runs/<shift>/discord-approvals.json` (atomic write), so a restart neither re-posts nor loses approvals. Once approved, the flag is due immediately (treat as approved with approvedAfterMinutes = minutes at approval time) and goes through the normal flag workflow and SonarQube gate.
- Supervisor: each check, post requests for new candidates (at most 2 per check, once per flag per shift), poll pending ones, log "Discord ✅ from <approver id> approved retiring <flag>" as Supervisor, and reply in Discord when that flag merges or is blocked. Only when DISCORD_BOT_TOKEN, DISCORD_CHANNEL_ID and DISCORD_APPROVER_IDS (comma separated) are all set; otherwise skip silently.
- Morning report: a short "Approved in Discord" section.
- sample-app: add two more realistic flags to approvals.json and code that are consistent across environments but `retirementApproved: false`, so Discord approval has real work: `legacy_tax_table` (off everywhere; used in pricing.mjs, when on uses an old VAT rate table) and `gift_wrap_option` (on everywhere; used in checkout.mjs buildOrderSummary and shipping.mjs). Tests for current production behaviour as before (legacy tests named "legacy behaviour (flag ...)").

## B. Colour-coded Discord cards
Extend src/discord.mjs with `postEmbed({ title, description, color, fields, url })` for the webhook (keep `post` working). Use embeds for live updates: green (0x2ecc71) merged, amber (0xf1c40f) blocked/held, red (0xe74c3c) failed or restart, blue (0x3498db) shift started/finished and the morning report. Include commit links and the SonarQube branch link (`https://sonarcloud.io/summary/new_code?id=<projectKey>&branch=<branch>`). Sign the morning report with a short, playful line from the crew (no invented facts).

Tests for all of it with fakes (no network).

Working rules: nobody can approve commands. Do not open, read or edit any `.env*` file. No inline code (`node -e`, `--eval`, `$(...)`, `sh -c`), no env or git-config inspection, no `git push`, no network calls. `git push` to temporary bare repos in tests may fail in your sandbox; do not debug that. Use file tools and plain commands: `npm test`, `node --test <file>`, `git status`, `git diff`. Finish with `npm test` green.
