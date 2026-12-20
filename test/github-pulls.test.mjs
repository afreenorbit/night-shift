import assert from "node:assert/strict";
import { test } from "node:test";
import { findOrOpenPullRequest, mergePullRequest, closePullRequest, commentOnPullRequest } from "../src/github-pulls.mjs";

test("findOrOpenPullRequest finds existing open PR or opens a new one", async () => {
  let requestMethod;
  let requestBody;
  const fetch = async (url, options) => {
    requestMethod = options?.method ?? "GET";
    requestBody = options?.body ? JSON.parse(options.body) : null;
    if (requestMethod === "GET") {
      return Response.json([{ number: 42, html_url: "https://github.com/a/b/pull/42", head: { ref: "night-shift/x", sha: "abc", label: "a:night-shift/x" }, title: "PR" }]);
    }
    return Response.json({ number: 43, html_url: "https://github.com/a/b/pull/43", head: { ref: "night-shift/y", sha: "def" }, title: "New PR" });
  };

  const existing = await findOrOpenPullRequest({ owner: "a", repo: "b", head: "night-shift/x", title: "T", body: "B", fetch });
  assert.equal(existing.number, 42);
  assert.equal(requestMethod, "GET");

  const opened = await findOrOpenPullRequest({ owner: "a", repo: "b", head: "night-shift/y", title: "T", body: "B", fetch });
  assert.equal(opened.number, 43);
  assert.equal(requestMethod, "POST");
  assert.equal(requestBody.title, "T");
});

test("mergePullRequest merges a PR", async () => {
  let requestBody;
  const fetch = async (url, options) => {
    requestBody = JSON.parse(options.body);
    return Response.json({ merged: true, sha: "sha123" });
  };
  const res = await mergePullRequest({ owner: "a", repo: "b", number: 1, sha: "sha123", title: "Merge", message: "Msg", fetch });
  assert.equal(res.merged, true);
  assert.equal(res.sha, "sha123");
  assert.equal(requestBody.sha, "sha123");
});

test("closePullRequest and commentOnPullRequest work", async () => {
  let patched = false;
  let commented = false;
  const fetch = async (url, options) => {
    if (options.method === "PATCH") patched = true;
    if (options.method === "POST") commented = true;
    return Response.json({ id: 1 });
  };
  await closePullRequest({ owner: "a", repo: "b", number: 1, fetch });
  assert.ok(patched);

  await commentOnPullRequest({ owner: "a", repo: "b", number: 1, body: "hold reason", fetch });
  assert.ok(commented);
});
