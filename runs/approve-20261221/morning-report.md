# Morning report: shift approve-20261221

Good afternoon. Here is what happened while you were away:

- 1 flag retired, 1 pull request merged, all checks passed
- SonarQube quality gate on main: Failed
- Needs you: nothing. Go get coffee.

**1 merged · 0 blocked · 0 failed · 7 skipped** · SonarQube gate on main: **failed**

On shift 0.8 h (14:01 to 14:47), 9 checks run, 0 restarts. Run log: `runs/approve-20261221/shift-log.md`.

Not finished: `rounding_v2` (queued).

## Flags

| Flag | Kept | Outcome | Pull request | Commit on main | SonarQube PR gate | Tirion rounds | SonarQube fix rounds |
|---|---|---|---|---|---|---|---|
| `returns_window_60d` | on | merged | [#10](https://github.com/afreenorbit/night-shift/pull/10) | [9c7dd64](https://github.com/afreenorbit/night-shift/commit/9c7dd64493986a4858e20ddbfb61e0a2432cf50c) | passed | 1 | 0 |
| `rounding_v2` | on | queued | — | — | — | — | — |

Skipped, never touched:

- `gift_wrap_option`: already removed from the code
- `legacy_tax_table`: already removed from the code
- `old_checkout_flow`: already removed from the code
- `express_checkout_button`: inconsistent or invalid environment states
- `ml_recommendations`: inconsistent or invalid environment states
- `checkout_v2`: retirement has not been approved
- `guildgate_kill_switch`: excluded control flag

## Approved in Discord

- `returns_window_60d`: ✅ from 1010234744606298162 at 14:17; merged ([9c7dd64](https://github.com/afreenorbit/night-shift/commit/9c7dd64493986a4858e20ddbfb61e0a2432cf50c)).

## What went wrong

- The SonarQube gate on main read failed in 4 checks (first at 14:32); no new flag was started while it did.
- `returns_window_60d`: Tirion exited incomplete, but its change passed every check and was used.
- `returns_window_60d`: merged, but the local main could not be updated: Updating 6545bcc..9c7dd64 error: Your local changes to the following files would be overwritten by merge: README.md docs/design.md Please commit your changes or stash them before you merge. Aborting.

## Needs a human

Nothing is waiting for you.

_Main is a little lighter this morning. Coffee's on us. — the night crew_
