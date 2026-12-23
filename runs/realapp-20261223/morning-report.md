# Morning report: shift realapp-20261223

Good afternoon. Here is what happened while you were away:

- Nothing merged tonight: nothing the crew tried got through
- 1 change failed
- 3 restarts, the last one: 13:39: the process stopped. 13:41: picked up again after step 4 of 9
- SonarQube quality gate on main: Passed
- Needs you: look at failed `ft_will_condition` [#28](https://github.com/afreenorbit/probate-frontend/pull/28)

**0 merged · 0 blocked · 1 failed · 2 skipped** · SonarQube gate on main: **passed**

On shift 0.6 h (13:18 to 13:56, still running), 2 checks run, 3 restarts. Run log: `runs/realapp-20261223/shift-log.md`.

## Flags

| Flag | Kept | Outcome | Pull request | Commit on main | SonarQube PR gate | Tirion rounds | SonarQube fix rounds |
|---|---|---|---|---|---|---|---|
| `ft_will_condition` | on | failed | [#28](https://github.com/afreenorbit/probate-frontend/pull/28) | — | — | — | — |

Skipped, never touched:

- `ft_pcq`: already removed from the code
- `ft_pcq_token`: already removed from the code

## What went wrong

- 13:18: the process stopped. 13:21: picked up again after step 3 of 9 (workspace) of `ft_will_condition`, with nothing finished done twice.
- 13:28: the process stopped. 13:29: picked up again after step 4 of 9 (build) of `ft_will_condition`, with nothing finished done twice.
- 13:39: the process stopped. 13:41: picked up again after step 4 of 9 (build) of `ft_will_condition`, with nothing finished done twice.
- `ft_will_condition`: the workflow stopped at step publish: Command failed: git push --force-with-lease origin night-shift/ft_will_condition To https://github.com/afreenorbit/probate-frontend.git ! [rejected] night-shift/ft_will_condition -> night-shift/ft_will_condition (stale info) error: failed to push some refs to 'https://github.com/afreenorbit/probate….

## Needs a human

- `ft_will_condition` (failed): the workflow stopped at step publish: Command failed: git push --force-with-lease origin night-shift/ft_will_condition To https://github.com/afreenorbit/probate-frontend.git ! [rejected] night-shift/ft_will_condition -> night-shift/ft_will_condition (stale info) error: failed to push some refs to 'https://github.com/afreenorbit/probate…. Branch: `night-shift/ft_will_condition`. Pull request: [#28](https://github.com/afreenorbit/probate-frontend/pull/28).

_We left the stubborn ones on your desk, with notes. — the night crew_
