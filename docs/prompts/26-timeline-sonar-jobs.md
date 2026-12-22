# The timeline must show the SonarQube janitor's jobs too

`scripts/timeline.mjs` turns a shift's `shift.json` and `shift-log.jsonl` into `timeline.html`. It only knows about
flags (`state.flags`, log lines with a `flag`). The SonarQube janitor's jobs are in `state.jobs`, and their log lines
carry a `job` instead of a `flag`. On a shift where the janitor merged four pull requests and the crew retired one
flag, the page shows "Merged 1" and leaves the janitor's work and its one failed job out.

Read `scripts/timeline.mjs` and `test/timeline.test.mjs` first. Then change only those two files:

1. Give every janitor job that started a lane of its own, like a flag's: the same blocks, badge, duration, branch, links
   and log lines. Use the job's log lines (`entry.job === name`). A job entry looks like
   `{ state, file, issues: [{ rule, message, line }], attempts, startedAt, finishedAt, result }`, and `result` has the same
   `branch`, `publish` and `merge` fields as a flag's. Under the job's name, where a flag shows "kept on", show the number of
   issues and the file, for example `2 issues in app/components/error.js`, or `1 issue in …`. Lanes of both kinds are
   ordered together by start time.
2. The Merged, Blocked and Failed counts in the header cover flags and jobs together. Jobs that are queued but not
   started are listed in the footer with the queued flags.
3. Commit links use the shift's own repository: `state.githubRepository` (`owner/name`) when it is a valid GitHub
   repository name, otherwise the default, as now. Never put an unvalidated value into a URL.
4. The empty message says that nothing was worked on only when there is neither a flag nor a job lane.
5. Old records without `jobs` or `githubRepository` must render exactly as before.

Everything from the record stays escaped, and the page stays self-contained. Add tests to `test/timeline.test.mjs` for: a
merged and a failed job next to a merged flag (counts, order, file and issue text, log lines), a commit link for another
repository, a malicious `githubRepository` and job file name, and an old record without jobs.

Run `node --test test/timeline.test.mjs` until it passes. Do not run npm or git, do not touch `.env*`, and change no other
file.
