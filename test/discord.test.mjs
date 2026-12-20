import assert from "node:assert/strict";
import { test } from "node:test";
import { createDiscordNotifier, markdownForDiscord } from "../src/discord.mjs";

const token = "s3cr3t-webhook-token";
const webhookUrl = `https://discord.com/api/webhooks/123456/${token}`;

function recordingFetch(responses) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const next = responses.shift();
    return typeof next === "function" ? next() : next;
  };
  return { fetch, calls };
}

function assertNoSecret(text) {
  assert.ok(!text.includes(token), `secret leaked: ${text}`);
  assert.ok(!text.includes("/api/webhooks/123456"), `webhook URL leaked: ${text}`);
}

test("is disabled without a webhook URL and never calls fetch", async () => {
  for (const value of [undefined, "", "   ", null]) {
    const notifier = createDiscordNotifier({
      webhookUrl: value,
      fetch: async () => { throw new Error("must not be called"); }
    });
    assert.equal(notifier.enabled, false);
    assert.deepEqual(await notifier.post("hello"), { ok: true, skipped: true });
  }
  assert.equal(createDiscordNotifier().enabled, false);
});

test("rejects non-Discord webhook URLs without echoing them", () => {
  const bad = [
    `http://discord.com/api/webhooks/123456/${token}`,
    `https://evil.example/api/webhooks/123456/${token}`,
    `https://discord.com.evil.example/api/webhooks/123456/${token}`,
    `https://discord.com/api/other/123456/${token}`,
    `https://discord.com:8443/api/webhooks/123456/${token}`,
    `https://user:pass@discord.com/api/webhooks/123456/${token}`,
    `https://discord.com/api/webhooks/123456`,
    `not a url ${token}`
  ];
  for (const url of bad) {
    assert.throws(() => createDiscordNotifier({ webhookUrl: url, fetch: async () => {} }), (error) => {
      assert.ok(error instanceof TypeError);
      assert.ok(!error.message.includes(url));
      assertNoSecret(error.message);
      return true;
    }, url);
  }
});

test("posts the Night Shift username and content as JSON to either Discord host", async () => {
  for (const url of [webhookUrl, `https://discordapp.com/api/webhooks/123456/${token}`]) {
    const { fetch, calls } = recordingFetch([new Response(null, { status: 204 })]);
    const notifier = createDiscordNotifier({ webhookUrl: url, fetch });
    assert.equal(notifier.enabled, true);
    assert.deepEqual(await notifier.post("shift finished"), { ok: true, messages: 1 });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, url);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers["content-type"], "application/json");
    assert.ok(calls[0].init.signal);
    assert.deepEqual(calls[0].body, { username: "Night Shift", content: "shift finished" });
  }
});

test("splits messages over 2000 characters on line boundaries", async () => {
  const line = "x".repeat(99);
  const text = Array.from({ length: 50 }, () => line).join("\n"); // 4999 characters
  const { fetch, calls } = recordingFetch(Array.from({ length: 5 }, () => new Response(null, { status: 204 })));
  const result = await createDiscordNotifier({ webhookUrl, fetch }).post(text);

  assert.equal(result.ok, true);
  assert.equal(calls.length, 3);
  const contents = calls.map(({ body }) => body.content);
  for (const content of contents) {
    assert.ok(content.length <= 2000);
    assert.ok(content.split("\n").every((part) => part === line));
  }
  assert.equal(contents.join("\n"), text);
});

test("sends exactly 2000 characters as one message and hard-splits an overlong line", async () => {
  const exact = createDiscordNotifier({ webhookUrl, ...recordingFetch([new Response(null, { status: 204 })]) });
  assert.deepEqual(await exact.post("a".repeat(2000)), { ok: true, messages: 1 });

  const long = `intro\n${"b".repeat(4500)}\nend`;
  const { fetch, calls } = recordingFetch(Array.from({ length: 5 }, () => new Response(null, { status: 204 })));
  assert.equal((await createDiscordNotifier({ webhookUrl, fetch }).post(long)).ok, true);
  const contents = calls.map(({ body }) => body.content);
  assert.deepEqual(contents.map((content) => content.length), [5, 2000, 2000, 504]);
  assert.equal(contents.join("\n").replace(/b\nb/g, "bb"), long);
});

test("waits retry_after once on HTTP 429 and retries", async () => {
  const sleeps = [];
  const { fetch, calls } = recordingFetch([
    Response.json({ message: "You are being rate limited.", retry_after: 1.5 }, { status: 429 }),
    new Response(null, { status: 204 })
  ]);
  const notifier = createDiscordNotifier({ webhookUrl, fetch, sleep: async (ms) => { sleeps.push(ms); } });
  assert.deepEqual(await notifier.post("hello"), { ok: true, messages: 1 });
  assert.deepEqual(sleeps, [1500]);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body, calls[0].body);
});

test("gives up after a second HTTP 429", async () => {
  const sleeps = [];
  const { fetch, calls } = recordingFetch([
    () => Response.json({ retry_after: 2 }, { status: 429 }),
    () => Response.json({ retry_after: 2 }, { status: 429 }),
    () => new Response(null, { status: 204 })
  ]);
  const result = await createDiscordNotifier({ webhookUrl, fetch, sleep: async (ms) => { sleeps.push(ms); } })
    .post("hello");
  assert.equal(result.ok, false);
  assert.equal(calls.length, 2);
  assert.deepEqual(sleeps, [2000]);
  assertNoSecret(result.reason);
});

test("network and HTTP failures return ok:false without throwing or leaking the URL", async () => {
  const offline = createDiscordNotifier({
    webhookUrl,
    fetch: async (url) => { throw new TypeError(`fetch failed for ${url}`, { cause: new Error(url) }); }
  });
  const result = await offline.post("hello");
  assert.equal(result.ok, false);
  assertNoSecret(result.reason);
  assertNoSecret(JSON.stringify(result));

  const serverError = createDiscordNotifier({
    webhookUrl,
    fetch: async () => new Response(`bad webhook ${webhookUrl}`, { status: 500 })
  });
  const failed = await serverError.post("hello");
  assert.deepEqual(failed, { ok: false, reason: "Discord returned HTTP 500", sent: 0 });

  const brokenSleep = createDiscordNotifier({
    webhookUrl,
    fetch: async () => Response.json({ retry_after: 1 }, { status: 429 }),
    sleep: async () => { throw new Error(webhookUrl); }
  });
  const slept = await brokenSleep.post("hello");
  assert.equal(slept.ok, false);
  assertNoSecret(slept.reason);
});

test("converts markdown tables into bullet lists", () => {
  const markdown = [
    "# Night shift",
    "",
    "| Flag | Status | Notes |",
    "| :--- | :----: | ----: |",
    "| rounding_v2 | removed | |",
    "| `a\\|b` | kept | owner asked |",
    "",
    "Done | for tonight."
  ].join("\n");
  assert.equal(markdownForDiscord(markdown), [
    "# Night shift",
    "",
    "- Flag: rounding_v2 · Status: removed",
    "- Flag: `a|b` · Status: kept · Notes: owner asked",
    "",
    "Done | for tonight."
  ].join("\n"));

  assert.equal(markdownForDiscord("a | b\n--|--\n1 | 2"), "- a: 1 · b: 2");
});

test("leaves non-table markdown and fenced tables alone", () => {
  const untouched = [
    "Some **bold** text with a | pipe",
    "- a list item",
    "```",
    "| a | b |",
    "|---|---|",
    "| 1 | 2 |",
    "```",
    "| header only |",
    "|---|"
  ].join("\n");
  assert.equal(markdownForDiscord(untouched), untouched);
  assert.equal(markdownForDiscord("| a | b |\n|---|---|---|\n| 1 | 2 |"), "| a | b |\n|---|---|---|\n| 1 | 2 |");
});
