# Flag Cleanup Night Shift

An overnight maintenance crew that turns a fully rolled-out or abandoned feature flag into a tested code cleanup for a maintainer to review.

[Guildgate](https://github.com/afreenorbit/guildgate-flagsmith) already identifies stale flags and can propose archiving them. Night Shift takes the next step by finding where application code still reads a flag and preparing a patch that preserves the behaviour users already see.

## First workflow

1. Read a Flagsmith scan for every environment the target code serves. Select one explicitly marked Boolean flag with a known state in every environment, identical defaults, and zero overrides. Skip active experiments and Guildgate control flags.
2. Find the flag reference in the target code. Hand the expected behaviour and relevant paths to Tirion in a disposable copy of the codebase.
3. Run the target tests, verify the flag reference is gone, and retain the patch and test results for review. A candidate may advance to a draft PR once its SonarQube check passes.
4. Save each completed Omega step. In the demo, stop the process after the patch is saved, then restart at verification. The morning report lists the proposed change, check results, and flags that were skipped.

The first demo will use one example flag and a local snapshot. Guildgate's existing approval workflow remains the place where a human can archive the flag. Discord can display the morning report once the local workflow works.

## Build status

This repository is starting with the workflow outline. The local Guildgate baseline passed 24 tests covering stale-flag detection and cleanup. The Night Shift agents, SonarQube checks and unattended run are pending.

See the [Night Shift submission rules](https://www.wemakedevs.org/hackathons/nightshift).
