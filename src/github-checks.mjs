// GitHub Actions results for a pushed branch, read from GitHub's public REST API. A token is optional: it is
// sent as a Bearer token only when the caller passes one, and it never appears in a result, an error or a log.
import { abortableSleep } from "./sleep.mjs";

const githubApi = "https://api.github.com";
const requestTimeoutMs = 10_000;
/** How often a rate-limited request (HTTP 403 or 429) is retried before the poll counts as "not yet". */
const RATE_LIMIT_RETRIES = 3;
const DEFAULT_RATE_LIMIT_WAIT_MS = 60_000;
const MAX_RATE_LIMIT_WAIT_MS = 5 * 60_000;
/** Run and job conclusions that do not fail a branch. */
const okConclusions = new Set(["success", "skipped", "neutral"]);
const namePattern = /^[A-Za-z0-9_.-]+$/;

/** The repository the crew pushes to, unless the CLI's GITHUB_REPOSITORY names another. */
export const DEFAULT_GITHUB_REPOSITORY = "afreenorbit/night-shift";

/** `owner/repo` as `{ owner, repo }`; throws on anything else. */
export function parseRepository(value = DEFAULT_GITHUB_REPOSITORY) {
  const parts = String(value ?? "").trim().split("/");
  if (parts.length !== 2 || !parts.every((part) => namePattern.test(part) && part !== "." && part !== "..")) {
    throw new TypeError(`A GitHub repository must look like owner/repo, got ${JSON.stringify(String(value ?? ""))}`);
  }
  return { owner: parts[0], repo: parts[1] };
}

function headerNumber(response, name) {
  const raw = response.headers?.get?.(name);
  if (raw === null || raw === undefined || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** How long GitHub asks us to wait after a rate-limited response. */
function rateLimitWaitMs(response, now) {
  const retryAfter = headerNumber(response, "retry-after");
  if (retryAfter !== null) return retryAfter * 1000;
  const reset = headerNumber(response, "x-ratelimit-reset");
  if (reset !== null && headerNumber(response, "x-ratelimit-remaining") === 0) return Math.max(1000, reset * 1000 - now());
  return DEFAULT_RATE_LIMIT_WAIT_MS;
}

/**
 * Fetches one API URL as JSON. A 403 or 429 waits as GitHub asks (capped, and never past `deadline`) and is
 * retried a few times. Throws `{ status }` errors whose messages never contain the token.
 */
async function getJson({ request, url, token, sleep, now, deadline, signal }) {
  const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "night-shift" };
  if (token) headers.Authorization = `Bearer ${token}`;
  for (let attempt = 0; ; attempt += 1) {
    const timeout = AbortSignal.timeout(requestTimeoutMs);
    const response = await request(url, { headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (response.ok) return response.json();
    const limited = response.status === 403 || response.status === 429;
    const remaining = deadline - now();
    if (!limited || attempt >= RATE_LIMIT_RETRIES || remaining <= 0 || signal?.aborted) {
      const error = new Error(limited ? `GitHub rate-limited the request (HTTP ${response.status})` : `GitHub returned HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    await sleep(Math.min(rateLimitWaitMs(response, now), MAX_RATE_LIMIT_WAIT_MS, remaining), signal);
  }
}

function failedStep(job) {
  const step = (job.steps ?? []).find((entry) => entry.conclusion && !okConclusions.has(entry.conclusion));
  return typeof step?.name === "string" ? step.name : null;
}

/** The failed jobs of a run, each with its first failed step; the run itself when its jobs cannot be read. */
async function failedJobsOf(run, get) {
  const fallback = [{ job: typeof run.name === "string" && run.name ? run.name : "workflow", step: null }];
  let body;
  try {
    body = await get(run.jobs_url ?? null, run.id);
  } catch {
    return fallback;
  }
  const failed = (body?.jobs ?? [])
    .filter((job) => job.status === "completed" && job.conclusion && !okConclusions.has(job.conclusion))
    .map((job) => ({ job: String(job.name ?? "job"), step: failedStep(job) }));
  return failed.length > 0 ? failed : fallback;
}

/**
 * Polls the GitHub Actions runs for `sha` on `branch` until they have all finished, or one has failed:
 * `{ status: "passed" | "failed" | "timed_out" | "cancelled", failedJobs: [{ job, step }], url, attempts }`.
 * A failed run is reported at once, with its failed jobs and steps, without waiting for the other runs.
 * Request errors and rate limits count as "not yet", so a short GitHub outage does not end the wait.
 * `signal` stops the wait early (status "cancelled"). `event` limits the runs to one trigger, such as
 * "pull_request".
 */
export async function waitForBranchChecks({
  owner, repo, branch, sha, event, timeoutMs = 25 * 60_000, intervalMs = 30_000, token,
  fetch: request = fetch, sleep = abortableSleep, now = Date.now, signal
}) {
  if (!namePattern.test(String(owner ?? "")) || !namePattern.test(String(repo ?? ""))) {
    throw new TypeError("waitForBranchChecks needs a GitHub owner and repo");
  }
  if (typeof branch !== "string" || !branch) throw new TypeError("waitForBranchChecks needs a branch");
  if (typeof sha !== "string" || !sha) throw new TypeError("waitForBranchChecks needs a commit sha");
  const deadline = now() + timeoutMs;
  const base = `${githubApi}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const runsUrl = `${base}/actions/runs?${new URLSearchParams({ branch, head_sha: sha, ...(event ? { event } : {}), per_page: "100" })}`;
  const actionsUrl = `https://github.com/${owner}/${repo}/actions?${new URLSearchParams({ query: `branch:${branch}` })}`;
  const get = (url) => getJson({ request, url, token, sleep, now, deadline, signal });
  const getJobs = (_jobsUrl, id) => get(`${base}/actions/runs/${encodeURIComponent(String(id))}/jobs?per_page=100`);
  let attempts = 0;
  let url = actionsUrl;
  let lastError;
  for (;;) {
    if (signal?.aborted) return { status: "cancelled", failedJobs: [], url, attempts };
    attempts += 1;
    try {
      const body = await get(runsUrl);
      const runs = (body?.workflow_runs ?? []).filter((run) => run && (run.head_sha === undefined || run.head_sha === sha));
      lastError = undefined;
      if (runs.length > 0) url = runs[0].html_url ?? url;
      const failed = runs.find((run) => run.status === "completed" && !okConclusions.has(run.conclusion));
      if (failed) {
        return { status: "failed", failedJobs: await failedJobsOf(failed, getJobs), url: failed.html_url ?? url, attempts };
      }
      if (runs.length > 0 && runs.every((run) => run.status === "completed")) {
        return { status: "passed", failedJobs: [], url, attempts };
      }
    } catch (error) {
      if (signal?.aborted) return { status: "cancelled", failedJobs: [], url, attempts };
      lastError = error.status ? error.message : "GitHub could not be reached";
    }
    const remaining = deadline - now();
    if (remaining <= 0) {
      return { status: "timed_out", failedJobs: [], url, attempts, ...(lastError ? { reason: lastError } : {}) };
    }
    await sleep(Math.min(intervalMs, remaining), signal);
  }
}
