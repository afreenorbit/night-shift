// SonarQube Cloud, read without a token. The free plan analyses only main and pull requests, so the crew's
// branches are judged through their pull requests.
import { abortableSleep } from "./sleep.mjs";

const sonarCloud = "https://sonarcloud.io";
const requestTimeoutMs = 10_000;
/** Statuses that mean the pull request list is not available to us (not an outage). */
const notExposed = new Set([401, 403, 404]);

function apiUrl(path, params) {
  const url = new URL(path, sonarCloud);
  url.search = new URLSearchParams(params).toString();
  return url.href;
}

function mainDashboardUrl(projectKey) {
  return apiUrl("/summary/overall", { id: projectKey, branch: "main" });
}

async function getJson(request, url) {
  const response = await request(url, { signal: AbortSignal.timeout(requestTimeoutMs) });
  if (!response.ok) {
    const error = new Error(`SonarQube returned HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function failingConditions(projectStatus) {
  return (projectStatus?.conditions ?? []).filter(({ status }) => status === "ERROR" || status === "WARN");
}

export async function readMainGate(projectKey, request = fetch) {
  if (!projectKey) {
    return { status: "pending", reason: "Set SONAR_PROJECT_KEY to read the public main-branch gate" };
  }
  const url = mainDashboardUrl(projectKey);
  let body;
  try {
    body = await getJson(request, apiUrl("/api/qualitygates/project_status", { projectKey, branch: "main" }));
  } catch (error) {
    const reason = error.status ? error.message : "SonarQube could not be reached";
    return { status: "pending", url, reason };
  }
  const { projectStatus } = body;
  const rawStatus = projectStatus?.status;
  if (rawStatus === "OK") return { status: "passed", url };
  if (rawStatus === "ERROR" || rawStatus === "WARN") {
    return { status: "failed", url, metrics: failingConditions(projectStatus).map(({ metricKey }) => metricKey) };
  }
  return { status: "pending", url, reason: "SonarQube has no main-branch verdict yet" };
}

function normalisePath(file) {
  return file.replaceAll("\\", "/").replace(/^\.\//, "");
}

function withoutTrailingSlashes(path) {
  let end = path.length;
  while (end > 0 && path[end - 1] === "/") end -= 1;
  return path.slice(0, end);
}

/**
 * Open issues of `target` (`{ branch }` or `{ pullRequest }`) whose repository-relative file passes `keep`, as
 * `{ key, rule, severity, type, message, file, line }`, across up to `maxPages` pages of 100.
 * Throws when SonarQube cannot be read, so a caller never mistakes "unknown" for "no issues".
 */
async function searchIssues({ projectKey, target, keep, request, maxPages }) {
  const prefix = `${projectKey}:`;
  const issues = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const body = await getJson(request, apiUrl("/api/issues/search", {
      componentKeys: projectKey, ...target, resolved: "false", ps: "100", p: String(page)
    }));
    for (const issue of body.issues ?? []) {
      const file = typeof issue.component === "string" && issue.component.startsWith(prefix)
        ? issue.component.slice(prefix.length)
        : issue.component;
      if (typeof file !== "string" || !keep(file)) continue;
      issues.push({
        key: issue.key ?? null,
        rule: issue.rule,
        severity: issue.severity ?? issue.impacts?.[0]?.severity ?? "UNKNOWN",
        type: issue.type ?? issue.cleanCodeAttributeCategory ?? "UNKNOWN",
        message: issue.message,
        file,
        line: issue.line ?? issue.textRange?.startLine ?? null
      });
    }
    const total = body.paging?.total ?? body.total ?? 0;
    if (page * 100 >= total || (body.issues ?? []).length === 0) break;
  }
  return issues;
}

function requireProjectKey(projectKey) {
  if (!projectKey) throw new TypeError("Set SONAR_PROJECT_KEY to read SonarQube issues");
}

/**
 * Open issues on `branch` with their keys and types, limited to the given files and to files under the given
 * directories. Throws when SonarQube cannot be read.
 */
export async function readOpenIssues({ projectKey, branch, files = [], paths = [], fetch: request = fetch, maxPages = 10 }) {
  requireProjectKey(projectKey);
  const wanted = new Set(files.map((file) => normalisePath(file)));
  const prefixes = paths.map((path) => `${withoutTrailingSlashes(normalisePath(path))}/`);
  const keep = (file) => wanted.has(file) || prefixes.some((prefix) => file.startsWith(prefix));
  return searchIssues({ projectKey, target: { branch }, keep, request, maxPages });
}

/** Open issues on `main` in files under `paths` (by default the sample app's source), for the SonarQube janitor. */
export async function readMainIssues({ projectKey, paths = ["sample-app/src"], fetch: request = fetch, maxPages = 10 }) {
  return readOpenIssues({ projectKey, branch: "main", paths, fetch: request, maxPages });
}

/** Every open issue SonarQube reports on a pull request. Throws when SonarQube cannot be read. */
export async function readPullRequestIssues({ projectKey, pullRequestNumber, fetch: request = fetch, maxPages = 10 }) {
  requireProjectKey(projectKey);
  const target = { pullRequest: String(pullRequestNumber) };
  return searchIssues({ projectKey, target, keep: () => true, request, maxPages });
}

/**
 * The commit SonarQube last analysed for a pull request: `{ exposed: true, sha }` (`sha` null when it has no
 * analysis yet), or `{ exposed: false }` when the API does not tell us.
 */
async function analysedCommit(request, projectKey, pullRequestNumber) {
  let body;
  try {
    body = await getJson(request, apiUrl("/api/project_pull_requests/list", { project: projectKey }));
  } catch (error) {
    if (notExposed.has(error.status)) return { exposed: false };
    throw error;
  }
  if (!Array.isArray(body?.pullRequests)) return { exposed: false };
  const entry = body.pullRequests.find((candidate) => String(candidate.key) === String(pullRequestNumber));
  if (!entry) return { exposed: true, sha: null };
  return entry.commit?.sha ? { exposed: true, sha: entry.commit.sha } : { exposed: false };
}

async function pullRequestStatus(request, projectKey, pullRequestNumber) {
  const body = await getJson(request, apiUrl("/api/qualitygates/project_status", { projectKey, pullRequest: String(pullRequestNumber) }));
  return body?.projectStatus;
}

/**
 * Polls until SonarQube has analysed `revision` (a git sha) for the pull request. When the API does not expose
 * the analysed commit, any verdict counts and the result says `revisionVerified: false`: it may be an earlier
 * commit's, so the caller has to make sure by other means (the GitHub Actions scan of `revision` finished).
 * Request errors count as "not yet". `signal` stops the wait early (status "cancelled").
 */
export async function waitForPullRequestAnalysis({
  projectKey, pullRequestNumber, revision, timeoutMs = 25 * 60_000, intervalMs = 30_000,
  fetch: request = fetch, sleep = abortableSleep, now = Date.now, signal
}) {
  const deadline = now() + timeoutMs;
  let attempts = 0;
  let lastError;
  for (;;) {
    if (signal?.aborted) return { status: "cancelled", attempts };
    attempts += 1;
    try {
      const commit = await analysedCommit(request, projectKey, pullRequestNumber);
      if (commit.exposed) {
        if (commit.sha === revision) return { status: "analysed", attempts, revisionVerified: true };
      } else {
        const projectStatus = await pullRequestStatus(request, projectKey, pullRequestNumber);
        if (projectStatus?.status && projectStatus.status !== "NONE") {
          return { status: "analysed", attempts, revisionVerified: false };
        }
      }
      lastError = undefined;
    } catch (error) {
      lastError = error.status ? error.message : "SonarQube could not be reached";
    }
    const remaining = deadline - now();
    if (remaining <= 0) {
      return { status: "timed_out", attempts, ...(lastError ? { reason: lastError } : {}) };
    }
    await sleep(Math.min(intervalMs, remaining), signal);
  }
}

export async function readPullRequestGate({ projectKey, pullRequestNumber, fetch: request = fetch }) {
  const url = apiUrl("/summary/new_code", { id: projectKey, pullRequest: String(pullRequestNumber) });
  let projectStatus;
  try {
    projectStatus = await pullRequestStatus(request, projectKey, pullRequestNumber);
  } catch (error) {
    const reason = error.status ? error.message : "SonarQube could not be reached";
    return { status: "pending", failedConditions: [], url, reason };
  }
  const failedConditions = failingConditions(projectStatus).map(({ metricKey, actualValue, errorThreshold }) => ({
    metric: metricKey, actual: actualValue, threshold: errorThreshold
  }));
  if (projectStatus?.status === "OK") return { status: "passed", failedConditions: [], url };
  if (projectStatus?.status === "ERROR" || projectStatus?.status === "WARN") {
    return { status: "failed", failedConditions, url };
  }
  return { status: "pending", failedConditions: [], url, reason: "SonarQube has no verdict for this pull request yet" };
}
