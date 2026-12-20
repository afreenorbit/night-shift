# Feedback form draft (Tirion and Omega)

Edit before submitting; these are the things we actually hit.

## Tirion

**What worked**
- `tirion --prompt` with `--mode build` made it easy to drive Tirion as a worker from scripts and from Omega.
- Session summaries (tool calls, files, tokens, cost, session id) made it simple to keep an honest build log.
- The permission floor caught real mistakes: an attempted `git push` to a default branch, inline `node -e` code, and edits to `.env*` files.
- `tirion doctor` and `tirion config dump` quickly showed which settings were live.

**What broke or was confusing**
- With `--prompt-permission-mode fail-on-ask`, one denied command cancels the whole run, even after 15 minutes of good work. A mode that denies the single call and lets the agent continue would suit unattended runs.
- An inherited `ANTHROPIC_BASE_URL=https://api.anthropic.com` (no `/v1`) produced `404 Not Found: the server sent no error body`. A hint about the base URL in that error would have saved time.
- On Groq's free tier (8k tokens per minute), the build-mode system prompt alone was about 7.4k tokens, so tool use was not possible. `tool_descriptions = "compact_catalog"` then dropped `apply_patch` from the tool list, which failed with "tool call validation failed".
- Reading `.env.example` is also blocked by the `.env*` rule; a carve-out for example files would help.
- `--reasoning-effort low` without `--build-base-model` silently routed to a cheaper model.

**What's missing**
- A documented way to pass a per-run allowlist for unattended workers (for example only `node --test` and file edits) without changing user settings.
- `tirion pr` only has `watch`; opening a PR headlessly would complete the worker loop.

## Omega

**What worked**
- `AgentWorkflowRunner` with `onCheckpoint` and a `FileOmegaDurableTaskJournalStore` gave real restart-safety: killed processes resumed at the next step without repeating journaled tool steps.
- `createProviderFromModel("anthropic:claude-...")` made switching providers a one-line change.
- `SubagentSupervisor` + `CommandSubagentRunner` + `FileSubagentSessionStore` fit running Tirion as a worker, including sweeping stale sessions after a crash.
- `scriptedModel` from `omega-core/testing` made the workflows testable offline.

**What broke or was confusing**
- The subagent API is large; recipe 52 helped, but a minimal "run one CLI worker and wait" example in the README would have helped.

**What's missing**
- A built-in loop or retry construct inside workflows (we put the Tirion retry and SonarQube fix rounds inside a tool step).
