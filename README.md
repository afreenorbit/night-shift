# Flag Cleanup Night Shift

An overnight maintenance crew that prepares a tested code cleanup when an approved feature flag has the same state across all environments.

[Guildgate](https://github.com/afreenorbit/guildgate-flagsmith) already identifies stale flags and proposes archiving them. Night Shift handles the remaining code path. The current demo uses a synthetic Flagsmith snapshot and a small checkout fixture. The workflow publishes a local report and keeps flag changes, GitHub publishing, and merges under human control.

## What runs

1. A deterministic scan checks each configured environment, requires an explicit retirement approval, and excludes Guildgate control flags. The Omega Scout explains the selected flag and which behaviour should remain.
2. Omega reads the SonarQube gate on the submission repository's `main` branch. A failing gate stops patch preparation. Otherwise, the workflow asks Tirion to generate the replacement checkout function and saves it in the disposable run directory.
3. The verification step checks the candidate’s scope and runs the original checkout test. The Omega Reviewer summarises the result from those observed checks. The morning report shows the `main` verdict and the candidate patch's pending SonarQube analysis.

## Run the demo

Install Node.js 22.18 or later and configure [Tirion](https://www.tirioncode.com/reference/getting-started/install/). Copy `.env.example` to `.env`, then set the Omega model endpoint and your local Tirion path. The included `tirion.example.toml` shows how to use Groq with `TIRION_SETTINGS_PATH` and `GROQ_API_KEY` supplied to the process. For Groq-backed Omega agents, set `OMEGA_MODEL_BASE_URL=https://api.groq.com/openai/v1`, `OMEGA_MODEL=openai/gpt-oss-120b`, and `OMEGA_MODEL_API_KEY` locally. Keep provider keys in your shell or ignored environment file.

```powershell
npm ci --ignore-scripts
npm test
npm run shift -- --directory runs/demo
```

Open `runs/demo/morning-report.json` and `runs/demo/checkout/checkout.mjs`. Each run directory holds its latest checkpoint, tool journal, and timestamped event log. Use one active worker per run directory and keep raw checkpoints private.

## Pull the plug

```powershell
npm run shift -- --directory runs/restart-demo --pause-before-verify
# When "Patch saved" appears, stop the worker with Ctrl+C.
npm run shift -- --directory runs/restart-demo --resume
```

The resumed workflow starts verification from the saved checkpoint. The restart test also kills the worker from a separate process and asserts that the patch step ran exactly once.

## Quality and submission status

The [SonarQube Cloud project](https://sonarcloud.io/summary/overall?id=afreenorbit_night-shift&branch=main) analyses `main` in GitHub Actions and waits for the quality gate. A candidate patch still needs a separate analysis before publishing.

Tirion with Groq generated the initial selector, worker, and workflow drafts and writes the checkout candidate during the demo. Codex helped set up the repository, corrected and integrated the generated code, and added the recovery and verification tests.

The live fixture run and crash test are short verification runs. A live Flagsmith feed, six-hour uninterrupted run, submission video, and feedback form are still pending. See the [Night Shift submission rules](https://www.wemakedevs.org/hackathons/nightshift).
