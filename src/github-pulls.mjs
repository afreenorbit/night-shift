// The crew's pull requests, through GitHub's REST API. The token is only ever sent to GitHub, as a Bearer
// token; it never appears in a result, an error or a log.
import { abortableSleep } from "./sleep.mjs";

const githubApi = "https://api.github.com";
const requestTimeoutMs = 10_000;
const RATE_LIMIT_RETRIES = 3;
const DEFAULT_RATE_LIMIT_WAIT_MS = 60_000;
const MAX_RATE_LIMIT_WAIT_MS = 5 * 60_000;
const namePattern = /^[A-Za-z0-9_.-]+$/;

function validateRepo(owner, repo) {
  if (!namePattern.test(String(owner ?? "")) || !namePattern.test(String(repo ?? ""))) {
    throw new TypeError("GitHub owner and repo must be valid");
  }
}

function headerNumber(response, name) {
  const raw = response.headers?.get?.(name);
  if (raw === null || raw === undefined || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function rateLimitWaitMs(response, now) {
  const retryAfter = headerNumber(response, "retry-after");
  if (retryAfter !== null) return retryAfter * 1000;
  const reset = headerNumber(response, "x-ratelimit-reset");
  if (reset !== null && headerNumber(response, "x-ratelimit-remaining") === 0) return Math.max(1000, reset * 1000 - now());
  return DEFAULT_RATE_LIMIT_WAIT_MS;
}

async function requestJson({
  request = fetch, url, options = {}, token, sleep = abortableSleep, now = Date.now,
  timeoutMs = RATE_LIMIT_RETRIES * MAX_RATE_LIMIT_WAIT_MS, signal
}) {
  const deadline = now() + timeoutMs;
  const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "night-shift", ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  for (let attempt = 0; ; attempt += 1) {
    const timeout = AbortSignal.timeout(requestTimeoutMs);
    const combinedSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const response = await request(url, { ...options, headers, signal: combinedSignal });
    if (response.ok) {
      if (response.status === 204) return null;
      return response.json();
    }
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

function repoApi(owner, repo) {
  return `${githubApi}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

/** Finds an open pull request from `head` into `base`, or opens one. Returns `{ number, html_url, sha, title }`. */
export async function findOrOpenPullRequest({
  owner, repo, head, base = "main", title, body, token,
  fetch = globalThis.fetch, sleep = abortableSleep, now = Date.now, signal
}) {
  validateRepo(owner, repo);
  if (typeof head !== "string" || !head) throw new TypeError("findOrOpenPullRequest needs a head branch");
  const baseApi = repoApi(owner, repo);
  const listUrl = `${baseApi}/pulls?${new URLSearchParams({ head: `${owner}:${head}`, base, state: "open" })}`;
  const prs = await requestJson({ request: fetch, url: listUrl, token, sleep, now, signal }) || [];
  const existing = prs.find((pr) => pr && pr.head && pr.head.ref === head);
  if (existing) {
    return {
      number: existing.number,
      html_url: existing.html_url,
      sha: existing.head.sha,
      title: existing.title
    };
  }

  // Create new PR
  const createUrl = `${baseApi}/pulls`;
  const created = await requestJson({
    request: fetch,
    url: createUrl,
    options: {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, head, base, body })
    },
    token, sleep, now, signal
  });
  return {
    number: created.number,
    html_url: created.html_url,
    sha: created.head.sha,
    title: created.title
  };
}

/** A pull request's state: `{ number, state, merged, headSha, mergeCommitSha }`. */
export async function getPullRequest({
  owner, repo, number, token,
  fetch = globalThis.fetch, sleep = abortableSleep, now = Date.now, signal
}) {
  validateRepo(owner, repo);
  if (!Number.isInteger(number)) throw new TypeError("getPullRequest needs a pull request number");
  const url = `${repoApi(owner, repo)}/pulls/${number}`;
  const pr = await requestJson({ request: fetch, url, token, sleep, now, signal });
  return {
    number, state: pr?.state ?? null, merged: Boolean(pr?.merged),
    headSha: pr?.head?.sha ?? null, mergeCommitSha: pr?.merge_commit_sha ?? null
  };
}

/** Merges a pull request (squash by default). GitHub refuses (HTTP 409) when its head is no longer `sha`. */
export async function mergePullRequest({
  owner, repo, number, sha, method = "squash", title, message, token,
  fetch = globalThis.fetch, sleep = abortableSleep, now = Date.now, signal
}) {
  validateRepo(owner, repo);
  if (!Number.isInteger(number)) throw new TypeError("mergePullRequest needs a pull request number");
  if (typeof sha !== "string" || !sha) throw new TypeError("mergePullRequest needs a head sha");
  const url = `${githubApi}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${encodeURIComponent(number)}/merge`;
  const result = await requestJson({
    request: fetch,
    url,
    options: {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sha, merge_method: method, commit_title: title, commit_message: message })
    },
    token, sleep, now, signal
  });
  return {
    merged: Boolean(result?.merged),
    sha: result?.sha ?? null,
    message: result?.message ?? null
  };
}

/** Closes a pull request without merging. */
export async function closePullRequest({
  owner, repo, number, token,
  fetch = globalThis.fetch, sleep = abortableSleep, now = Date.now, signal
}) {
  validateRepo(owner, repo);
  if (!Number.isInteger(number)) throw new TypeError("closePullRequest needs a pull request number");
  const url = `${githubApi}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${encodeURIComponent(number)}`;
  await requestJson({
    request: fetch,
    url,
    options: {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: "closed" })
    },
    token, sleep, now, signal
  });
  return { closed: true };
}

/** Comments on a pull request, once: an identical earlier comment is not posted again. */
export async function commentOnPullRequest({
  owner, repo, number, body, token,
  fetch = globalThis.fetch, sleep = abortableSleep, now = Date.now, signal
}) {
  validateRepo(owner, repo);
  if (!Number.isInteger(number)) throw new TypeError("commentOnPullRequest needs a pull request number");
  if (typeof body !== "string" || !body) throw new TypeError("commentOnPullRequest needs a body");
  const url = `${repoApi(owner, repo)}/issues/${number}/comments`;
  const earlier = await requestJson({ request: fetch, url: `${url}?per_page=100`, token, sleep, now, signal });
  const same = Array.isArray(earlier) ? earlier.find((comment) => comment?.body === body) : null;
  if (same) return { commented: false, id: same.id ?? null };
  const result = await requestJson({
    request: fetch,
    url,
    options: {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body })
    },
    token, sleep, now, signal
  });
  return { commented: true, id: result?.id ?? null };
}
