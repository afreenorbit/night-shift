import { abortableSleep } from "./sleep.mjs";

const sonarCloud = "https://sonarcloud.io";
const requestTimeoutMs = 10_000;

function apiUrl(path, params) {
  const url = new URL(path, sonarCloud);
  url.search = new URLSearchParams(params).toString();
  return url.href;
}

function dashboardUrl(projectKey, branch) {
  return apiUrl("/summary/overall", { id: projectKey, branch });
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
  const url = dashboardUrl(projectKey, "main");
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

/**
 * Polls the branch's analyses until one for `revision` (a git sha) exists.
 * Request errors count as "not yet" so a short SonarQube outage does not end the wait. `signal` stops the
 * wait early (status "cancelled"), for example when GitHub Actions failed and no analysis will come.
 */
export async function waitForBranchAnalysis({
  projectKey, branch, revision, timeoutMs = 25 * 60_000, intervalMs = 30_000,
  fetch: request = fetch, sleep = abortableSleep, now = Date.now, signal
}) {
  const deadline = now() + timeoutMs;
  const url = apiUrl("/api/project_analyses/search", { project: projectKey, branch });
  let attempts = 0;
  let lastError;
  for (;;) {
    if (signal?.aborted) return { status: "cancelled", attempts };
    attempts += 1;
    try {
      const { analyses = [] } = await getJson(request, url);
      const analysis = analyses.find((entry) => entry.revision === revision);
      if (analysis) return { status: "analysed", analysisDate: analysis.date, attempts };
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


export async function readBranchGate({ projectKey, branch, fetch: request = fetch }) {
  const url = dashboardUrl(projectKey, branch);
  let body;
  try {
    body = await getJson(request, apiUrl("/api/qualitygates/project_status", { projectKey, branch }));
  } catch (error) {
    const reason = error.status ? error.message : "SonarQube could not be reached";
    return { status: "pending", failedConditions: [], url, reason };
  }
  const projectStatus = body.projectStatus;
  const failedConditions = failingConditions(projectStatus).map(({ metricKey, actualValue, errorThreshold }) => ({
    metric: metricKey, actual: actualValue, threshold: errorThreshold
  }));
  if (projectStatus?.status === "OK") return { status: "passed", failedConditions: [], url };
  if (projectStatus?.status === "ERROR" || projectStatus?.status === "WARN") {
    return { status: "failed", failedConditions, url };
  }
  return { status: "pending", failedConditions: [], url, reason: "SonarQube has no verdict for this branch yet" };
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
 * Open issues on `branch` whose repository-relative file passes `keep`, as
 * `{ key, rule, severity, type, message, file, line }`, across up to `maxPages` pages of 100.
 * Throws when SonarQube cannot be read, so a caller never mistakes "unknown" for "no issues".
 */
async function searchIssues({ projectKey, branch, keep, request, maxPages }) {
  const prefix = `${projectKey}:`;
  const issues = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const body = await getJson(request, apiUrl("/api/issues/search", {
      componentKeys: projectKey, branch, resolved: "false", ps: "100", p: String(page)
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
 * Open issues on the branch, limited to the given repository-relative files.
 * Throws when SonarQube cannot be read, so a caller never mistakes "unknown" for "no issues".
 */
export async function readBranchIssues({ projectKey, branch, files, fetch: request = fetch, maxPages = 10 }) {
  const wanted = new Set((files ?? []).map((file) => normalisePath(file)));
  const issues = await searchIssues({ projectKey, branch, keep: (file) => wanted.has(file), request, maxPages });
  return issues.map(({ rule, severity, message, file, line }) => ({ rule, severity, message, file, line }));
}

/**
 * Open issues on `branch` with their keys and types (`{ key, rule, severity, type, message, file, line }`),
 * limited to the given files and to files under the given directories. Throws when SonarQube cannot be read.
 */
export async function readOpenIssues({ projectKey, branch, files = [], paths = [], fetch: request = fetch, maxPages = 10 }) {
  requireProjectKey(projectKey);
  const wanted = new Set(files.map((file) => normalisePath(file)));
  const prefixes = paths.map((path) => `${withoutTrailingSlashes(normalisePath(path))}/`);
  const keep = (file) => wanted.has(file) || prefixes.some((prefix) => file.startsWith(prefix));
  return searchIssues({ projectKey, branch, keep, request, maxPages });
}

/** Open issues on `main` in files under `paths` (by default the sample app's source), for the SonarQube janitor. */
export async function readMainIssues({ projectKey, paths = ["sample-app/src"], fetch: request = fetch, maxPages = 10 }) {
  return readOpenIssues({ projectKey, branch: "main", paths, fetch: request, maxPages });
}

export async function waitForPullRequestAnalysis({
  projectKey, pullRequestNumber, revision, timeoutMs = 25 * 60_000, intervalMs = 30_000,
  fetch: request = fetch, sleep = abortableSleep, now = Date.now, signal
}) {
  const deadline = now() + timeoutMs;
  const url = apiUrl("/api/qualitygates/project_status", { projectKey, pullRequest: String(pullRequestNumber) });
  let attempts = 0;
  let lastError;
  for (;;) {
    if (signal?.aborted) return { status: "cancelled", attempts };
    attempts += 1;
    try {
      const body = await getJson(request, url);
      const projectStatus = body?.projectStatus;
      if (projectStatus && projectStatus.status && projectStatus.status !== "NONE") {
        return { status: "analysed", attempts };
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
  const url = dashboardUrl(projectKey, `PR-${pullRequestNumber}`);
  let body;
  try {
    body = await getJson(request, apiUrl("/api/qualitygates/project_status", { projectKey, pullRequest: String(pullRequestNumber) }));
  } catch (error) {
    const reason = error.status ? error.message : "SonarQube could not be reached";
    return { status: "pending", failedConditions: [], url, reason };
  }
  const projectStatus = body.projectStatus;
  const failedConditions = failingConditions(projectStatus).map(({ metricKey, actualValue, errorThreshold }) => ({
    metric: metricKey, actual: actualValue, threshold: errorThreshold
  }));
  if (projectStatus?.status === "OK") return { status: "passed", failedConditions: [], url };
  if (projectStatus?.status === "ERROR" || projectStatus?.status === "WARN") {
    return { status: "failed", failedConditions, url };
  }
  return { status: "pending", failedConditions: [], url, reason: "SonarQube has no verdict for this pull request yet" };
}

async function searchPrIssues({ projectKey, pullRequestNumber, keep, request, maxPages }) {
  const prefix = `${projectKey}:`;
  const issues = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const body = await getJson(request, apiUrl("/api/issues/search", {
      componentKeys: projectKey, pullRequest: String(pullRequestNumber), resolved: "false", ps: "100", p: String(page)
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

export async function readPullRequestIssues({ projectKey, pullRequestNumber, files, fetch: request = fetch, maxPages = 10 }) {
  const wanted = new Set((files ?? []).map((file) => normalisePath(file)));
  const issues = await searchPrIssues({ projectKey, pullRequestNumber, keep: (file) => wanted.has(file), request, maxPages });
  return issues.map(({ rule, severity, message, file, line }) => ({ rule, severity, message, file, line }));
}
