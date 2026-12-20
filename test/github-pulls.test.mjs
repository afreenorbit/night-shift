import assert from "node:assert/strict";
import { test } from "node:test";
import {
  closePullRequest, commentOnPullRequest, findOrOpenPullRequest, getPullRequest, mergePullRequest
} from "../src/github-pulls.mjs";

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
    return Response.json(options.method ? { id: 1 } : []);
  };
  await closePullRequest({ owner: "a", repo: "b", number: 1, fetch });
  assert.ok(patched);

  await commentOnPullRequest({ owner: "a", repo: "b", number: 1, body: "hold reason", fetch });
  assert.ok(commented);
});

test("the same comment is posted only once", async () => {
  let posts = 0;
  const fetch = async (url, options) => {
    if (options.method === "POST") posts += 1;
    return Response.json(options.method ? { id: 2 } : [{ id: 9, body: "hold reason" }]);
  };
  assert.deepEqual(await commentOnPullRequest({ owner: "a", repo: "b", number: 1, body: "hold reason", fetch }), { commented: false, id: 9 });
  assert.equal(posts, 0);
});

test("reuses only an open pull request into the same base, and reads a pull request's state", async () => {
  const urls = [];
  const fetch = async (url) => {
    urls.push(url);
    return Response.json(url.includes("?") ? [] : { number: 5, state: "closed", merged: true, head: { sha: "abc" }, merge_commit_sha: "def" });
  };
  assert.deepEqual(await getPullRequest({ owner: "a", repo: "b", number: 5, fetch }),
    { number: 5, state: "closed", merged: true, headSha: "abc", mergeCommitSha: "def" });
  await findOrOpenPullRequest({
    owner: "a", repo: "b", head: "night-shift/x", title: "T", body: "B",
    fetch: async (url, options) => (options.method
      ? Response.json({ number: 6, html_url: "u", head: { sha: "abc" }, title: "T" })
      : fetch(url))
  });
  assert.equal(urls.at(-1), "https://api.github.com/repos/a/b/pulls?head=a%3Anight-shift%2Fx&base=main&state=open");
});

test("rate limits wait as GitHub asks and are retried; other errors never carry the token", async () => {
  const sleeps = [];
  const responses = [
    new Response(null, { status: 429, headers: { "retry-after": "120" } }),
    new Response(null, { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "90" } }),
    Response.json({ merged: true, sha: "m" })
  ];
  const merged = await mergePullRequest({
    owner: "a", repo: "b", number: 1, sha: "abc", token: "secret-token",
    fetch: async () => responses.shift(), sleep: async (ms) => { sleeps.push(ms); }, now: () => 0
  });
  assert.equal(merged.sha, "m");
  assert.deepEqual(sleeps, [120_000, 90_000]);

  await assert.rejects(
    mergePullRequest({ owner: "a", repo: "b", number: 1, sha: "abc", token: "secret-token", fetch: async () => new Response(null, { status: 409 }) }),
    (error) => error.status === 409 && !error.message.includes("secret-token")
  );
});
