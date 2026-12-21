import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildEmbeds, COLORS, createDiscordNotifier, markdownForDiscord, sonarBranchUrl } from "../src/discord.mjs";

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

test("postEmbed sends one colour-coded card with fields and a link", async () => {
  const { fetch, calls } = recordingFetch([new Response(null, { status: 204 })]);
  const notifier = createDiscordNotifier({ webhookUrl, fetch });
  const result = await notifier.postEmbed({
    title: "✅ alpha_flow merged into main", description: "Retired `alpha_flow`.", color: COLORS.merged,
    url: "https://github.com/afreenorbit/night-shift/commit/abc",
    fields: [{ name: "Commit on main", value: "[abc](https://github.com/afreenorbit/night-shift/commit/abc)", inline: true }, { name: "empty", value: " " }],
    footer: "— the night crew"
  });
  assert.deepEqual(result, { ok: true, messages: 1 });
  assert.equal(calls[0].url, webhookUrl);
  assert.deepEqual(calls[0].body, {
    username: "Night Shift",
    embeds: [{
      title: "✅ alpha_flow merged into main", url: "https://github.com/afreenorbit/night-shift/commit/abc", color: 0x2ecc71,
      description: "Retired `alpha_flow`.",
      fields: [{ name: "Commit on main", value: "[abc](https://github.com/afreenorbit/night-shift/commit/abc)", inline: true }],
      footer: { text: "— the night crew" }
    }]
  });
  assert.deepEqual(COLORS, { merged: 0x2ecc71, held: 0xf1c40f, failed: 0xe74c3c, info: 0x3498db });
  assert.deepEqual(await createDiscordNotifier().postEmbed({ title: "x" }), { ok: true, skipped: true });
});

test("postEmbed splits a long description over several cards and keeps `post` working", async () => {
  const line = "y".repeat(99);
  const description = Array.from({ length: 90 }, () => line).join("\n"); // 8999 characters
  const { fetch, calls } = recordingFetch(Array.from({ length: 4 }, () => new Response(null, { status: 204 })));
  const notifier = createDiscordNotifier({ webhookUrl, fetch });
  const result = await notifier.postEmbed({ title: "Morning report", description, color: COLORS.info, footer: "signed" });
  assert.deepEqual(result, { ok: true, messages: 3 });
  const embeds = calls.map(({ body }) => body.embeds[0]);
  assert.equal(embeds[0].title, "Morning report");
  assert.ok(embeds.slice(1).every((embed) => embed.title === undefined));
  assert.ok(embeds.every((embed) => embed.color === COLORS.info && embed.description.length <= 4096));
  assert.deepEqual(embeds.map((embed) => embed.footer?.text), [undefined, undefined, "signed"]);
  assert.equal(embeds.map((embed) => embed.description).join("\n"), description);
  assert.deepEqual(await notifier.post("still text"), { ok: true, messages: 1 });
  assert.deepEqual(calls.at(-1).body, { username: "Night Shift", content: "still text" });
});

test("postEmbed retries a 429 once, reports failures without the URL, and refuses an empty card", async () => {
  const sleeps = [];
  const { fetch, calls } = recordingFetch([Response.json({ retry_after: 0.5 }, { status: 429 }), new Response(null, { status: 204 })]);
  const notifier = createDiscordNotifier({ webhookUrl, fetch, sleep: async (ms) => { sleeps.push(ms); } });
  assert.deepEqual(await notifier.postEmbed({ title: "t" }), { ok: true, messages: 1 });
  assert.deepEqual(sleeps, [500]);
  assert.deepEqual(calls[1].body, calls[0].body);

  const failing = createDiscordNotifier({ webhookUrl, fetch: async () => new Response(webhookUrl, { status: 500 }) });
  const failed = await failing.postEmbed({ title: "t", description: "d" });
  assert.deepEqual(failed, { ok: false, reason: "Discord returned HTTP 500", sent: 0 });
  const offline = createDiscordNotifier({ webhookUrl, fetch: async (url) => { throw new Error(url); } });
  assertNoSecret(JSON.stringify(await offline.postEmbed({ title: "t" })));
  assert.deepEqual(await failing.postEmbed({ description: "  " }), { ok: false, reason: "Nothing to post" });
});

test("postFiles sends payload_json and the files in one multipart message, retrying a 429 once", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-discord-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  const files = [];
  for (const name of ["comic.png", "voice-note.mp3", "dashboard.html", "digest.html", "extra.txt"]) {
    await writeFile(join(directory, name), `contents of ${name}`);
    files.push({ path: join(directory, name), name });
  }
  const calls = [];
  const responses = [Response.json({ retry_after: 0.5 }, { status: 429 }), new Response(null, { status: 204 })];
  const sleeps = [];
  const notifier = createDiscordNotifier({
    webhookUrl,
    fetch: async (url, init) => { calls.push({ url, init }); return responses.shift(); },
    sleep: async (ms) => { sleeps.push(ms); }
  });
  assert.deepEqual(await notifier.postFiles({ content: "Also from tonight's crew", files }), { ok: true, files: 4 });
  assert.deepEqual(sleeps, [500]);
  assert.equal(calls.length, 2);
  const { url, init } = calls[1];
  assert.equal(url, webhookUrl);
  assert.equal(init.method, "POST");
  assert.ok(init.body instanceof FormData);
  assert.equal(init.headers, undefined, "fetch sets the multipart boundary itself");
  assert.deepEqual([...init.body.keys()], ["payload_json", "files[0]", "files[1]", "files[2]", "files[3]"]);
  const payload = JSON.parse(init.body.get("payload_json"));
  assert.equal(payload.username, "Night Shift");
  assert.equal(payload.content, "Also from tonight's crew");
  assert.equal(init.body.get("files[1]").name, "voice-note.mp3");
  assert.equal(await init.body.get("files[1]").text(), "contents of voice-note.mp3");
});

test("postFiles never throws and its reasons never contain the webhook URL", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-discord-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  const path = join(directory, "digest.html");
  await writeFile(path, "<p>hi</p>");
  const files = [{ path, name: "digest.html" }];
  const fetches = [
    async (url) => { throw new Error(`fetch failed for ${url}`); },
    async () => new Response(webhookUrl, { status: 413 })
  ];
  for (const fetch of fetches) {
    const result = await createDiscordNotifier({ webhookUrl, fetch }).postFiles({ content: "x", files });
    assert.equal(result.ok, false);
    assertNoSecret(JSON.stringify(result));
  }
  const notifier = createDiscordNotifier({ webhookUrl, fetch: async () => { throw new Error("must not be called"); } });
  assert.deepEqual(await notifier.postFiles({ content: "x", files: [] }), { ok: false, reason: "Nothing to post" });
  assert.deepEqual(await notifier.postFiles({ content: "x", files: [{ path: join(directory, "gone"), name: "gone" }] }),
    { ok: false, reason: "Could not read the attachment gone" });
  assert.deepEqual(await createDiscordNotifier().postFiles({ content: "x", files }), { ok: true, skipped: true });
});

test("buildEmbeds keeps every card inside Discord's limits and drops bad colours and links", () => {
  const [card] = buildEmbeds({ title: "t".repeat(300), color: 0x1000000, url: "javascript:alert(1)", description: "d" });
  assert.equal(card.title.length, 256);
  assert.ok(card.title.endsWith("…"));
  assert.equal(card.color, undefined);
  assert.equal(card.url, undefined);

  const fields = Array.from({ length: 30 }, (_, index) => ({ name: `field ${index}`, value: "v".repeat(2000) }));
  const embeds = buildEmbeds({ title: "t", description: "d".repeat(4000), fields, footer: "f" });
  for (const embed of embeds) {
    const size = (embed.title?.length ?? 0) + (embed.description?.length ?? 0) + (embed.footer?.text.length ?? 0) +
      (embed.fields ?? []).reduce((sum, field) => sum + field.name.length + field.value.length, 0);
    assert.ok(size <= 6000, `embed of ${size} characters`);
    assert.ok((embed.fields ?? []).length <= 25);
    assert.ok((embed.fields ?? []).every((field) => field.value.length <= 1024));
  }
  assert.equal(embeds.length, 2, "the fields and footer move to a second card");
  assert.equal(embeds[1].footer.text, "f");
  assert.deepEqual(buildEmbeds({}), []);
});

test("sonarBranchUrl links the SonarQube Cloud new-code summary of a branch", () => {
  assert.equal(sonarBranchUrl("afreenorbit_night-shift", "night-shift/alpha_flow"),
    "https://sonarcloud.io/summary/new_code?id=afreenorbit_night-shift&branch=night-shift/alpha_flow");
  assert.equal(sonarBranchUrl("a&b", "main"), "https://sonarcloud.io/summary/new_code?id=a%26b&branch=main");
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
  assert.equal(markdownForDiscord("| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n| x\\| | \\|y |\r\nafter"), "- a: 1 · b: 2\n- a: x| · b: |y\nafter");
  assert.equal(markdownForDiscord("```\n| a |\n```\n| c |\n|---|\n| 3 |"), "```\n| a |\n```\n- c: 3");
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
