# Flag Cleanup Night Shift

An overnight maintenance crew that turns a fully rolled-out or abandoned feature flag into a tested code cleanup for a maintainer to review.

[Guildgate](https://github.com/afreenorbit/guildgate-flagsmith) already identifies stale flags and can propose archiving them. Night Shift takes the next step by finding where application code still reads a flag and preparing a patch that preserves the behaviour users already see.

## Workflow

1. Read a Flagsmith scan for every environment the target code serves. Select one explicitly marked Boolean flag with a known state in every environment, identical defaults, and zero overrides. Skip active experiments and Guildgate control flags.
2. Find the flag reference in the target code. Hand the expected behaviour and relevant paths to Tirion in a disposable copy of the codebase.
3. Run the target tests, verify the flag reference is gone, and retain the patch and test results for review. A candidate may advance to a draft PR once its SonarQube check passes.
4. Save each completed Omega step. Stop the process after the patch is saved, then restart at verification. The morning report lists the proposed change, check results, and flags that were skipped.

The first demo uses an example flag and a local snapshot. Guildgate's existing approval workflow remains the place where a human can archive the flag.

## Verify the recovery harness

With Node.js 22.18 or newer, run `npm ci --ignore-scripts` and `npm test`. The recovery test starts an Omega worker, kills it during verification, and resumes from disk. It checks that patch preparation ran once and verification started twice. The patch in this test is a fixture. The test needs no model credentials or Flagsmith account.

Each run directory holds its initial input, latest Omega checkpoint, tool journal, and timestamped event log. Use one active worker per run directory and resume after the previous process has exited. Keep the run directory private and review any evidence before publishing it.

## Connect SonarQube Cloud

Import this repository into [SonarQube Cloud](https://sonarcloud.io/) and select GitHub Actions as the analysis method. In this repository's Actions settings, set the variables `SONAR_ORGANIZATION` and `SONAR_PROJECT_KEY` using the values shown by SonarQube. Store the analysis token as the `SONAR_TOKEN` Actions secret. Run **Quality** on `main` and check the project's quality gate. The workflow waits for the gate and fails if it fails.

## Build status

The local Guildgate baseline passed 24 tests covering stale-flag detection and cleanup. The offline checkout fixture and Omega recovery harness are tested. The Tirion worker, two-agent handoff, live quality gate and six-hour unattended run are pending. Codex helped set up the repository, CI configuration and Omega recovery harness.

See the [Night Shift submission rules](https://www.wemakedevs.org/hackathons/nightshift).
