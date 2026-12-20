import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readMainGate, readMainIssues, readOpenIssues, readPullRequestGate, readPullRequestIssues, waitForPullRequestAnalysis
} from "../src/sonar.mjs";

test("SonarQube verdicts use the requested public project and main branch", async () => {
  const passed = await readMainGate("sample", async (url, { signal }) => {
    assert.equal(url, "https://sonarcloud.io/api/qualitygates/project_status?projectKey=sample&branch=main");
    assert.ok(signal);
    return Response.json({ projectStatus: { status: "OK" } });
  });
  assert.equal(passed.status, "passed");
  assert.equal(passed.url, "https://sonarcloud.io/summary/overall?id=sample&branch=main");

  const failed = await readMainGate("sample", async () => Response.json({
    projectStatus: {
      status: "ERROR",
      conditions: [{ status: "ERROR", metricKey: "new_coverage" }, { status: "OK", metricKey: "other" }]
    }
  }));
  assert.equal(failed.status, "failed");
  assert.deepEqual(failed.metrics, ["new_coverage"]);
});

test("missing and unavailable SonarQube results remain pending", async () => {
  assert.equal((await readMainGate()).status, "pending");
  assert.equal((await readMainGate("sample", async () => new Response(null, { status: 404 }))).status, "pending");
  assert.equal((await readMainGate("sample", async () => Response.json({ projectStatus: { status: "NONE" } }))).status, "pending");
  assert.equal((await readMainGate("sample", async () => { throw new Error("offline"); })).status, "pending");
});

const pullRequests = (...entries) => () => Response.json({ pullRequests: entries });

test("waits until SonarQube has analysed the pull request's head commit, not an earlier one", async () => {
  const urls = [];
  let clock = 0;
  const responses = [
    pullRequests(),
    pullRequests({ key: "3", commit: { sha: "old" } }),
    () => { throw new Error("offline"); },
    pullRequests({ key: "3", commit: { sha: "abc123" } })
  ];
  const result = await waitForPullRequestAnalysis({
    projectKey: "sample", pullRequestNumber: 3, revision: "abc123", timeoutMs: 60_000, intervalMs: 5_000,
    fetch: async (url, { signal }) => {
      assert.ok(signal);
      urls.push(url);
      return responses.shift()();
    },
    sleep: async (ms) => { clock += ms; },
    now: () => clock
  });
  assert.deepEqual(result, { status: "analysed", attempts: 4, revisionVerified: true });
  assert.equal(urls[0], "https://sonarcloud.io/api/project_pull_requests/list?project=sample");
  assert.equal(clock, 15_000);
});

test("when SonarQube does not name the analysed commit, a verdict counts but is marked unverified", async () => {
  for (const list of [() => new Response(null, { status: 403 }), pullRequests({ key: "3" })]) {
    let clock = 0;
    const verdicts = [() => new Response(null, { status: 404 }), () => Response.json({ projectStatus: { status: "OK" } })];
    const result = await waitForPullRequestAnalysis({
      projectKey: "sample", pullRequestNumber: 3, revision: "abc123", timeoutMs: 60_000, intervalMs: 5_000,
      fetch: async (url) => {
        if (url.includes("project_pull_requests")) return list();
        assert.equal(url, "https://sonarcloud.io/api/qualitygates/project_status?projectKey=sample&pullRequest=3");
        return verdicts.shift()();
      },
      sleep: async (ms) => { clock += ms; },
      now: () => clock
    });
    assert.deepEqual(result, { status: "analysed", attempts: 2, revisionVerified: false });
  }
});

test("gives up waiting for an analysis after the timeout", async () => {
  let clock = 0;
  const sleeps = [];
  const result = await waitForPullRequestAnalysis({
    projectKey: "sample", pullRequestNumber: 3, revision: "abc123", timeoutMs: 12_000, intervalMs: 5_000,
    fetch: async () => Response.json({ pullRequests: [] }),
    sleep: async (ms) => { sleeps.push(ms); clock += ms; },
    now: () => clock
  });
  assert.equal(result.status, "timed_out");
  assert.deepEqual(sleeps, [5_000, 5_000, 2_000]);
  assert.equal(result.attempts, 4);
});

test("reads a pull request gate with its failed conditions", async () => {
  const failed = await readPullRequestGate({
    projectKey: "sample", pullRequestNumber: 3,
    fetch: async (url) => {
      assert.equal(url, "https://sonarcloud.io/api/qualitygates/project_status?projectKey=sample&pullRequest=3");
      return Response.json({
        projectStatus: {
          status: "ERROR",
          conditions: [
            { status: "ERROR", metricKey: "new_coverage", actualValue: "61.0", errorThreshold: "80" },
            { status: "OK", metricKey: "new_bugs", actualValue: "0", errorThreshold: "0" }
          ]
        }
      });
    }
  });
  assert.deepEqual(failed, {
    status: "failed",
    failedConditions: [{ metric: "new_coverage", actual: "61.0", threshold: "80" }],
    url: "https://sonarcloud.io/summary/new_code?id=sample&pullRequest=3"
  });

  const passed = await readPullRequestGate({
    projectKey: "sample", pullRequestNumber: 3, fetch: async () => Response.json({ projectStatus: { status: "OK" } })
  });
  assert.equal(passed.status, "passed");
  for (const fetch of [
    async () => new Response(null, { status: 404 }),
    async () => { throw new Error("offline"); },
    async () => Response.json({ projectStatus: { status: "NONE" } })
  ]) {
    const pending = await readPullRequestGate({ projectKey: "sample", pullRequestNumber: 3, fetch });
    assert.equal(pending.status, "pending");
    assert.deepEqual(pending.failedConditions, []);
    assert.equal(typeof pending.reason, "string");
  }
});

test("lists every open issue of a pull request, across pages", async () => {
  const urls = [];
  const pages = [
    {
      paging: { pageIndex: 1, pageSize: 100, total: 101 },
      issues: [
        { rule: "javascript:S1481", severity: "MINOR", message: "Remove unused variable", component: "sample:sample-app/src/pricing.mjs", line: 12 },
        ...Array.from({ length: 99 }, (_, index) => ({ rule: "r", severity: "INFO", message: "m", component: `sample:other/${index}.mjs` }))
      ]
    },
    {
      paging: { pageIndex: 2, pageSize: 100, total: 101 },
      issues: [{
        rule: "javascript:S1854", impacts: [{ severity: "HIGH" }], message: "Useless assignment",
        component: "sample:sample-app/test/pricing.test.mjs", textRange: { startLine: 7 }
      }]
    }
  ];
  const issues = await readPullRequestIssues({
    projectKey: "sample", pullRequestNumber: 3,
    fetch: async (url, { signal }) => {
      assert.ok(signal);
      urls.push(url);
      return Response.json(pages.shift());
    }
  });
  assert.equal(urls[0], "https://sonarcloud.io/api/issues/search?componentKeys=sample&pullRequest=3&resolved=false&ps=100&p=1");
  assert.equal(urls.length, 2);
  assert.equal(issues.length, 101);
  assert.deepEqual(issues.at(-1), {
    key: null, rule: "javascript:S1854", severity: "HIGH", type: "UNKNOWN", message: "Useless assignment",
    file: "sample-app/test/pricing.test.mjs", line: 7
  });
});

test("an unreadable issue list is an error, not an empty list", async () => {
  await assert.rejects(readPullRequestIssues({
    projectKey: "sample", pullRequestNumber: 3, fetch: async () => new Response(null, { status: 503 })
  }), /HTTP 503/);
  await assert.rejects(readMainIssues({ projectKey: "sample", fetch: async () => { throw new Error("offline"); } }), /offline/);
  await assert.rejects(readMainIssues({ projectKey: "", fetch: async () => assert.fail("no request without a project") }), /SONAR_PROJECT_KEY/);
});

test("reads the open issues on main under sample-app/src, with keys and types, across pages", async () => {
  const urls = [];
  const pages = [
    {
      paging: { total: 101 },
      issues: [
        { key: "AX-1", rule: "javascript:S1488", severity: "MINOR", type: "CODE_SMELL", message: "Return it", component: "sample:sample-app/src/pricing.mjs", line: 38 },
        { key: "AX-2", rule: "javascript:S1135", severity: "INFO", type: "CODE_SMELL", message: "TODO", component: "sample:sample-app/test/pricing.test.mjs", line: 3 },
        { key: "AX-3", rule: "javascript:S3776", severity: "CRITICAL", type: "CODE_SMELL", message: "Complex", component: "sample:src/shift.mjs", line: 3 },
        { key: "AX-4", rule: "javascript:S100", severity: "MINOR", type: "CODE_SMELL", message: "Dir", component: "sample:sample-app/srcs/other.mjs" },
        { key: "AX-5", rule: "javascript:S1128", message: "Unused", component: "sample:sample-app/src" },
        ...Array.from({ length: 95 }, (_, index) => ({ key: `F-${index}`, rule: "r", severity: "INFO", message: "m", component: `sample:other/${index}.mjs` }))
      ]
    },
    {
      paging: { total: 101 },
      issues: [{
        key: "AX-6", rule: "javascript:S3863", impacts: [{ severity: "LOW" }], cleanCodeAttributeCategory: "CONSISTENT",
        message: "Merge the imports", component: "sample:sample-app/src/checkout.mjs", textRange: { startLine: 9 }
      }]
    }
  ];
  const issues = await readMainIssues({
    projectKey: "sample",
    fetch: async (url, { signal }) => {
      assert.ok(signal);
      urls.push(url);
      return Response.json(pages.shift());
    }
  });
  assert.deepEqual(urls, [
    "https://sonarcloud.io/api/issues/search?componentKeys=sample&branch=main&resolved=false&ps=100&p=1",
    "https://sonarcloud.io/api/issues/search?componentKeys=sample&branch=main&resolved=false&ps=100&p=2"
  ]);
  assert.deepEqual(issues, [
    { key: "AX-1", rule: "javascript:S1488", severity: "MINOR", type: "CODE_SMELL", message: "Return it", file: "sample-app/src/pricing.mjs", line: 38 },
    { key: "AX-6", rule: "javascript:S3863", severity: "LOW", type: "CONSISTENT", message: "Merge the imports", file: "sample-app/src/checkout.mjs", line: 9 }
  ]);
});

test("reads one file's open issues on a branch", async () => {
  const issues = await readOpenIssues({
    projectKey: "sample", branch: "night-shift/sonar-pricing", files: ["sample-app\\src\\pricing.mjs"],
    fetch: async (url) => {
      assert.equal(url, "https://sonarcloud.io/api/issues/search?componentKeys=sample&branch=night-shift%2Fsonar-pricing&resolved=false&ps=100&p=1");
      return Response.json({
        paging: { total: 2 },
        issues: [
          { key: "B-1", rule: "javascript:S1488", severity: "MINOR", type: "CODE_SMELL", message: "Return it", component: "sample:sample-app/src/pricing.mjs", line: 40 },
          { key: "B-2", rule: "javascript:S1488", severity: "MINOR", type: "CODE_SMELL", message: "Return it", component: "sample:sample-app/src/cart.mjs", line: 4 }
        ]
      });
    }
  });
  assert.deepEqual(issues.map(({ key, file }) => [key, file]), [["B-1", "sample-app/src/pricing.mjs"]]);
});

test("directory paths match with or without trailing slashes", async () => {
  const component = (file) => ({ key: file, rule: "r", severity: "MINOR", type: "CODE_SMELL", message: "m", component: `sample:${file}`, line: 1 });
  const fetch = async () => Response.json({
    paging: { total: 4 },
    issues: ["sample-app/src/a.mjs", "sample-app/srcx/b.mjs", "sample-app/test/c.mjs", "docs/d.md"].map(component)
  });
  const keys = async (paths) => (await readOpenIssues({ projectKey: "sample", branch: "main", paths, fetch })).map(({ key }) => key);
  assert.deepEqual(await keys(["sample-app/src"]), ["sample-app/src/a.mjs"]);
  assert.deepEqual(await keys(["sample-app/src///", "sample-app\\test\\"]), ["sample-app/src/a.mjs", "sample-app/test/c.mjs"]);
  assert.deepEqual(await keys([`./docs${"/".repeat(100_000)}`]), ["docs/d.md"]);
  assert.deepEqual(await keys([`docs${"/".repeat(100_000)}x`]), []);
});
