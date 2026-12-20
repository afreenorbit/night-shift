import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_GITHUB_REPOSITORY, parseRepository, waitForBranchChecks } from "../src/github-checks.mjs";

const sha = "0123456789abcdef0123456789abcdef01234567";
const runsUrl = `https://api.github.com/repos/afreenorbit/night-shift/actions/runs?branch=night-shift%2Fold_checkout_flow&head_sha=${sha}&per_page=100`;

function fakeClock() {
  const clock = { now: 0, sleeps: [] };
  clock.read = () => clock.now;
  clock.sleep = async (ms) => {
    clock.sleeps.push(ms);
    clock.now += ms;
  };
  return clock;
}

/** A fetch that answers each URL from `routes` (a function of the URL or a list played in order) and records requests. */
function fakeFetch(routes) {
  const requests = [];
  const fetch = async (url, options) => {
    requests.push({ url, headers: options?.headers ?? {}, signal: options?.signal });
    for (const [prefix, answer] of Object.entries(routes)) {
      if (!url.startsWith(prefix)) continue;
      const next = Array.isArray(answer) ? (answer.length > 1 ? answer.shift() : answer[0]) : answer;
      return typeof next === "function" ? next(url) : next.clone();
    }
    throw new Error(`unexpected request ${url}`);
  };
  return { fetch, requests };
}

const run = (id, status, conclusion, name = "Quality") => ({
  id, name, status, conclusion, head_sha: sha, html_url: `https://github.com/afreenorbit/night-shift/actions/runs/${id}`
});
const runs = (...list) => Response.json({ total_count: list.length, workflow_runs: list });

function wait(fetch, clock, extra = {}) {
  return waitForBranchChecks({
    owner: "afreenorbit", repo: "night-shift", branch: "night-shift/old_checkout_flow", sha,
    timeoutMs: 60_000, intervalMs: 10_000, fetch, sleep: clock.sleep, now: clock.read, ...extra
  });
}

test("passes once every run for the commit has finished successfully, with no token unless one is given", async () => {
  const clock = fakeClock();
  const { fetch, requests } = fakeFetch({
    "https://api.github.com/repos/afreenorbit/night-shift/actions/runs?": [
      runs(),
      runs(run(7, "in_progress", null)),
      runs(run(7, "completed", "success"), run(8, "completed", "skipped", "Other"))
    ]
  });
  const result = await wait(fetch, clock);
  assert.deepEqual(result, { status: "passed", failedJobs: [], url: "https://github.com/afreenorbit/night-shift/actions/runs/7", attempts: 3 });
  assert.equal(requests[0].url, runsUrl);
  assert.equal(requests[0].headers.Accept, "application/vnd.github+json");
  assert.ok(requests[0].signal, "every request has a timeout");
  assert.ok(requests.every(({ headers }) => !("Authorization" in headers)));
  assert.deepEqual(clock.sleeps, [10_000, 10_000]);

  const secret = "ghp_secret_value";
  const authed = fakeFetch({ "https://api.github.com/": runs(run(9, "completed", "success")) });
  const withToken = await wait(authed.fetch, fakeClock(), { token: secret });
  assert.equal(withToken.status, "passed");
  assert.equal(authed.requests[0].headers.Authorization, `Bearer ${secret}`);
  assert.ok(!JSON.stringify(withToken).includes(secret));
});

test("a failed run is reported at once with its failed jobs and steps", async () => {
  const clock = fakeClock();
  const { fetch, requests } = fakeFetch({
    "https://api.github.com/repos/afreenorbit/night-shift/actions/runs/41/jobs": Response.json({
      jobs: [
        { name: "tests", status: "completed", conclusion: "failure", steps: [
          { name: "Set up job", conclusion: "success" },
          { name: "Run npm ci --ignore-scripts", conclusion: "success" },
          { name: "Run npm test", conclusion: "failure" },
          { name: "Post checkout", conclusion: "skipped" }
        ] },
        { name: "sonar", status: "completed", conclusion: "skipped", steps: [] }
      ]
    }),
    "https://api.github.com/repos/afreenorbit/night-shift/actions/runs?": runs(run(41, "completed", "failure"), run(42, "in_progress", null, "Other"))
  });
  const result = await wait(fetch, clock);
  assert.deepEqual(result, {
    status: "failed", failedJobs: [{ job: "tests", step: "Run npm test" }],
    url: "https://github.com/afreenorbit/night-shift/actions/runs/41", attempts: 1
  });
  assert.equal(requests[1].url, "https://api.github.com/repos/afreenorbit/night-shift/actions/runs/41/jobs?per_page=100");
  assert.deepEqual(clock.sleeps, []);

  // Jobs that cannot be read still name the failed run.
  const unreadable = fakeFetch({
    "https://api.github.com/repos/afreenorbit/night-shift/actions/runs/5/jobs": new Response(null, { status: 500 }),
    "https://api.github.com/repos/afreenorbit/night-shift/actions/runs?": runs(run(5, "completed", "startup_failure"))
  });
  assert.deepEqual((await wait(unreadable.fetch, fakeClock())).failedJobs, [{ job: "Quality", step: null }]);
});

test("rate limits wait as GitHub asks and are retried; errors count as not yet until the timeout", async () => {
  const clock = fakeClock();
  const limited = new Response(null, { status: 429, headers: { "retry-after": "3" } });
  const { fetch } = fakeFetch({
    "https://api.github.com/": [limited, runs(run(1, "completed", "success"))]
  });
  const result = await wait(fetch, clock);
  assert.equal(result.status, "passed");
  assert.equal(result.attempts, 1, "a rate-limited request is retried within the same poll");
  assert.deepEqual(clock.sleeps, [3_000]);

  const resetClock = fakeClock();
  resetClock.now = 1_000_000;
  const exhausted = new Response(null, {
    status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(1_000_000 / 1000 + 20) }
  });
  const always = fakeFetch({ "https://api.github.com/": exhausted });
  const timedOut = await wait(always.fetch, resetClock, { timeoutMs: 100_000 });
  assert.equal(timedOut.status, "timed_out");
  assert.match(timedOut.reason, /rate-limited the request \(HTTP 403\)/);
  assert.equal(resetClock.sleeps[0], 20_000, "waits until the rate limit resets");
  assert.ok(resetClock.now - 1_000_000 <= 100_000, "never waits past the deadline");

  const offline = fakeClock();
  const down = await wait(async () => { throw new Error("offline"); }, offline, { timeoutMs: 25_000 });
  assert.deepEqual(down, { status: "timed_out", failedJobs: [], url: "https://github.com/afreenorbit/night-shift/actions?query=branch%3Anight-shift%2Fold_checkout_flow", attempts: 4, reason: "GitHub could not be reached" });
  assert.deepEqual(offline.sleeps, [10_000, 10_000, 5_000]);
});

test("an aborted wait stops at once", async () => {
  const controller = new AbortController();
  const clock = fakeClock();
  const { fetch } = fakeFetch({ "https://api.github.com/": () => {
    controller.abort();
    return runs(run(3, "in_progress", null));
  } });
  const result = await wait(fetch, clock, { signal: controller.signal });
  assert.equal(result.status, "cancelled");
  assert.equal(result.attempts, 1);
});

test("the repository comes from owner/repo, by default the crew's own", async () => {
  assert.equal(DEFAULT_GITHUB_REPOSITORY, "afreenorbit/night-shift");
  assert.deepEqual(parseRepository(), { owner: "afreenorbit", repo: "night-shift" });
  assert.deepEqual(parseRepository("someone/fork.of-night_shift"), { owner: "someone", repo: "fork.of-night_shift" });
  for (const bad of ["", "nope", "a/b/c", "a/..", "a b/c", "https://github.com/a/b"]) {
    assert.throws(() => parseRepository(bad), /owner\/repo/, bad);
  }
  await assert.rejects(waitForBranchChecks({ owner: "a", repo: "b/c", branch: "x", sha }), /owner and repo/);
  await assert.rejects(waitForBranchChecks({ owner: "a", repo: "b", branch: "", sha }), /branch/);
});
