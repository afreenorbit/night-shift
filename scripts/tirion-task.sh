#!/usr/bin/env bash
# Run one build task through Tirion and record the session in docs/tirion-sessions.md.
# Usage: scripts/tirion-task.sh "<title>" <prompt-file> [model] [effort]
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
unset ANTHROPIC_BASE_URL
title="$1"; prompt_file="$2"; model="${3:-claude-opus-5-5}"; effort="${4:-high}"
out="$(mktemp)"
"$TIRION_BIN" --cd . --mode build --access workspace --prompt-permission-mode fail-on-ask \
  --no-subagents --build-base-model "$model" --reasoning-effort "$effort" --timeout 1800 \
  --prompt "@$prompt_file" 2>&1 | grep -v 'sandbox' | tee "$out"
summary="$(grep -E '^tirion: (completed|failed|incomplete|cancelled)' "$out" | tail -1)"
printf -- '- **%s** (`%s`): %s\n' "$title" "$prompt_file" "${summary#tirion: }" >> docs/tirion-sessions.md
rm -f "$out"
