/** A file whose janitor job failed this many times is left alone for the rest of the shift. */
export const MAX_JANITOR_ATTEMPTS = 2;

const activeStates = new Set(["queued", "running"]);

/** `sonar-<file stem>` (no shift tag), e.g. `sonar-pricing` for sample-app/src/pricing.mjs; safe as a branch name. */
export function janitorJobName(file) {
  const base = String(file).split("/").pop() ?? "";
  const stem = base.includes(".") ? base.slice(0, base.indexOf(".")) : base;
  const safe = trimDashes(stem.replace(/[^A-Za-z0-9_-]+/g, "-"));
  return `sonar-${safe || "file"}`;
}

function trimDashes(text) {
  let start = 0;
  let end = text.length;
  while (start < end && text[start] === "-") start += 1;
  while (end > start && text[end - 1] === "-") end -= 1;
  return text.slice(start, end);
}

/** Issues grouped by file, files in path order and each file's issues by line. */
export function groupIssuesByFile(issues) {
  const byFile = new Map();
  for (const issue of issues ?? []) {
    if (typeof issue?.file !== "string" || !issue.file) continue;
    if (!byFile.has(issue.file)) byFile.set(issue.file, []);
    byFile.get(issue.file).push(issue);
  }
  return [...byFile.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([file, list]) => ({
      file,
      issues: list.sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || String(a.key).localeCompare(String(b.key)))
    }));
}

function uniqueName(file, jobs, taken, tag) {
  const base = tag ? `${janitorJobName(file)}-${tag}` : janitorJobName(file);
  for (let suffix = 1; ; suffix += 1) {
    const name = suffix === 1 ? base : `${base}-${suffix}`;
    const owner = jobs[name]?.file;
    if ((owner === undefined || owner === file) && !taken.has(name)) return name;
  }
}

/**
 * `MMDD-HHmm` in UTC of an ISO time, e.g. `1223-0248` for 2026-12-23T02:48:05.210Z; an empty string when the time
 * is missing or not valid. A shift's tag keeps its janitor branches apart from those of an earlier night.
 */
export function shiftTag(startedAt) {
  if (typeof startedAt !== "string" || !startedAt) return "";
  const time = new Date(startedAt);
  if (Number.isNaN(time.getTime())) return "";
  const two = (value) => String(value).padStart(2, "0");
  return `${two(time.getUTCMonth() + 1)}${two(time.getUTCDate())}-${two(time.getUTCHours())}${two(time.getUTCMinutes())}`;
}

/**
 * Plans one janitor job per file with open issues. `jobs` is the shift's janitor job map. A file is skipped
 * while its job is queued or running, once it merged or was blocked, and after its job failed
 * MAX_JANITOR_ATTEMPTS times; a job that failed fewer times gets another attempt under the same name.
 * A new job is named `sonar-<file stem>-<tag>` (`sonar-<file stem>` without a `tag`), with `-2` and so on added when
 * two files share a stem; a file that already has a job keeps that job's name, whatever the tag is.
 * Returns `{ queue: [{ name, file, issues, attempt }], skipped: [{ name, file, reason }] }`.
 */
export function planJanitorJobs(issues, jobs = {}, tag = "") {
  const queue = [];
  const skipped = [];
  const taken = new Set();
  for (const { file, issues: fileIssues } of groupIssuesByFile(issues)) {
    const existing = Object.entries(jobs).find(([, entry]) => entry?.file === file);
    if (existing) {
      const [name, entry] = existing;
      const attempts = entry.attempts ?? 1;
      let reason = null;
      if (activeStates.has(entry.state)) reason = `already ${entry.state}`;
      else if (entry.state === "merged") reason = "already fixed in this shift";
      else if (entry.state === "blocked") reason = "blocked earlier in this shift; it needs a human";
      else if (attempts >= MAX_JANITOR_ATTEMPTS) reason = `failed ${attempts} times in this shift`;
      if (reason) {
        skipped.push({ name, file, reason });
        continue;
      }
      taken.add(name);
      queue.push({ name, file, issues: fileIssues, attempt: attempts + 1 });
      continue;
    }
    const name = uniqueName(file, jobs, taken, typeof tag === "string" ? tag : "");
    taken.add(name);
    queue.push({ name, file, issues: fileIssues, attempt: 1 });
  }
  return { queue, skipped };
}
