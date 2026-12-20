import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  APPROVE_TEXT, createDiscordApprovals, findRetirementCandidates, readApproval, replyToApproval, requestApproval
} from "../src/discord-approvals.mjs";

const token = "bot-s3cr3t-token";
const channelId = "111111111111111111";
const messageId = "222222222222222222";
const owner = "333333333333333333";
const bot = "444444444444444444";
const reactionsUrl = `https://discord.com/api/v10/channels/${channelId}/messages/${messageId}/reactions/%E2%9C%85`;

const sampleApprovals = JSON.parse(await readFile(new URL("./fixtures/sample-app/flags/approvals.json", import.meta.url), "utf8"));
const state = (enabled, overrides = 0) => ({ enabled, segmentOverrides: overrides, identityOverrides: 0 });
const flag = (name, extra = {}) => ({
  name, type: "boolean", retirementApproved: false, approvedAfterMinutes: null,
  states: { staging: state(true), production: state(true) }, ...extra
});
const envelope = (flags) => ({ environments: ["staging", "production"], flags });

/** A fetch that records each call and plays back `responses` in order (functions are called). */
function recordingFetch(responses) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init, body: init.body === undefined ? undefined : JSON.parse(init.body) });
    const next = responses.shift();
    return typeof next === "function" ? next(url, init) : next;
  };
  return { fetch, calls };
}

function assertNoToken(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  assert.ok(!text.includes(token), `token leaked: ${text}`);
}

test("candidates are the sample app's consistent, unapproved flags", () => {
  assert.deepEqual(findRetirementCandidates(sampleApprovals), [
    { name: "gift_wrap_option", keep: true },
    { name: "legacy_tax_table", keep: false }
  ]);
});

test("candidates exclude approved, overridden, inconsistent, non-Boolean, duplicate and guildgate_ flags", () => {
  const candidates = findRetirementCandidates(envelope([
    flag("ready_on"),
    flag("ready_off", { states: { staging: state(false), production: state(false) } }),
    flag("already_approved", { retirementApproved: true, approvedAfterMinutes: 30 }),
    flag("overridden", { states: { staging: state(true), production: state(true, 1) } }),
    flag("disagrees", { states: { staging: state(true), production: state(false) } }),
    flag("missing_env", { states: { staging: state(true) } }),
    flag("multivariate", { type: "string" }),
    flag("twice"),
    flag("twice"),
    flag("guildgate_brake"),
    null
  ]));
  assert.deepEqual(candidates, [{ name: "ready_off", keep: false }, { name: "ready_on", keep: true }]);
  assert.throws(() => findRetirementCandidates(null), TypeError);
  assert.throws(() => findRetirementCandidates({ flags: [] }), TypeError);
});

test("requestApproval posts one card with the Bot header, adds ✅ itself and returns the message id", async () => {
  const { fetch, calls } = recordingFetch([
    Response.json({ id: messageId, channel_id: channelId }),
    new Response(null, { status: 204 })
  ]);
  const id = await requestApproval({
    token, channelId, flag: "gift_wrap_option", keep: true, files: ["sample-app/src/checkout.mjs", "sample-app/src/shipping.mjs"], fetch
  });
  assert.equal(id, messageId);
  assert.equal(calls.length, 2);

  const [post, react] = calls;
  assert.equal(post.url, `https://discord.com/api/v10/channels/${channelId}/messages`);
  assert.equal(post.init.method, "POST");
  assert.equal(post.init.headers.authorization, `Bot ${token}`);
  assert.equal(post.init.headers["content-type"], "application/json");
  assert.ok(post.init.signal);
  assert.deepEqual(post.body.allowed_mentions, { parse: [] });
  assert.equal(post.body.embeds.length, 1);
  const [embed] = post.body.embeds;
  assert.equal(embed.title, "Retire `gift_wrap_option`?");
  assert.deepEqual(embed.fields.map(({ name }) => name), ["Kept behaviour", "Files that use it", "Approve"]);
  assert.match(embed.fields[0].value, /^\*\*on\*\*/);
  assert.equal(embed.fields[1].value, "`sample-app/src/checkout.mjs`\n`sample-app/src/shipping.mjs`");
  assert.equal(embed.fields[2].value, APPROVE_TEXT);
  assert.equal(APPROVE_TEXT, "React ✅ to approve tonight's cleanup. Only listed approvers count.");

  assert.equal(react.url, `${reactionsUrl}/@me`);
  assert.equal(react.init.method, "PUT");
  assert.equal(react.init.headers.authorization, `Bot ${token}`);
  assert.equal(react.init.body, undefined);
});

test("requestApproval says when nothing was posted, never with the token, and survives a failed reaction", async () => {
  for (const fetch of [
    async () => new Response(`no access for Bot ${token}`, { status: 403 }),
    async (url, init) => { throw new Error(`failed ${url} ${init.headers.authorization}`); },
    async () => Response.json({ nope: true })
  ]) {
    await assert.rejects(requestApproval({ token, channelId, flag: "x_flag", keep: false, fetch }), (error) => {
      assert.match(error.message, /^the approval request was not posted: /);
      assertNoToken(error.message);
      return true;
    });
  }
  const { fetch } = recordingFetch([Response.json({ id: messageId }), new Response(null, { status: 403 })]);
  assert.equal(await requestApproval({ token, channelId, flag: "x_flag", keep: false, fetch }), messageId);
  await assert.rejects(requestApproval({ token, channelId: "../../guilds/1", flag: "x", keep: true, fetch }), TypeError);
  await assert.rejects(requestApproval({ token: "", channelId, flag: "x", keep: true, fetch }), TypeError);
});

test("readApproval counts only listed approvers who are not bots", async () => {
  const read = async (users) => {
    const { fetch, calls } = recordingFetch([Response.json(users)]);
    const result = await readApproval({ token, channelId, messageId, approverIds: [owner, bot], fetch });
    assert.equal(calls[0].url, `${reactionsUrl}?limit=100`);
    assert.equal(calls[0].init.method, "GET");
    assert.equal(calls[0].init.headers.authorization, `Bot ${token}`);
    return result;
  };
  assert.deepEqual(await read([{ id: bot, bot: true }]), { approved: false, approvedBy: null });
  assert.deepEqual(await read([{ id: bot, bot: true }, { id: "555" }]), { approved: false, approvedBy: null });
  assert.deepEqual(await read([{ id: bot, bot: true }, { id: "555" }, { id: owner }]), { approved: true, approvedBy: owner });
  assert.deepEqual(await read([]), { approved: false, approvedBy: null });
});

test("readApproval waits retry_after once on HTTP 429 and gives up after a second one", async () => {
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };
  const once = recordingFetch([Response.json({ retry_after: 0.25 }, { status: 429 }), Response.json([{ id: owner }])]);
  assert.deepEqual(await readApproval({ token, channelId, messageId, approverIds: [owner], fetch: once.fetch, sleep }),
    { approved: true, approvedBy: owner });
  assert.deepEqual(sleeps, [250]);
  assert.equal(once.calls.length, 2);

  const twice = recordingFetch([
    () => Response.json({ retry_after: 1 }, { status: 429 }),
    () => Response.json({ retry_after: 1 }, { status: 429 }),
    () => Response.json([{ id: owner }])
  ]);
  const limited = await readApproval({ token, channelId, messageId, approverIds: [owner], fetch: twice.fetch, sleep });
  assert.deepEqual(limited, { approved: false, approvedBy: null, error: "Discord is still rate limiting after one retry" });
  assert.equal(twice.calls.length, 2);
});

test("readApproval never throws and never returns the token", async () => {
  const cases = [
    [async () => new Response(`Unknown Message for Bot ${token}`, { status: 404 }), "Discord returned HTTP 404"],
    [async (url, init) => { throw new TypeError(`fetch failed: ${init.headers.authorization}`); }, "Discord could not be reached"],
    [async () => Response.json({ not: "a list" }), "Discord returned an unexpected reaction list"],
    [async () => new Response("not json", { status: 200 }), "Discord returned an unexpected reaction list"]
  ];
  for (const [fetch, error] of cases) {
    const result = await readApproval({ token, channelId, messageId, approverIds: [owner], fetch });
    assert.deepEqual(result, { approved: false, approvedBy: null, error });
    assertNoToken(result);
  }
  const brokenSleep = await readApproval({
    token, channelId, messageId, approverIds: [owner],
    fetch: async () => Response.json({ retry_after: 1 }, { status: 429 }),
    sleep: async () => { throw new Error(token); }
  });
  assert.equal(brokenSleep.approved, false);
  assertNoToken(brokenSleep);
  const badId = await readApproval({ token, channelId, messageId: "1/../../x", approverIds: [owner], fetch: async () => { throw new Error("must not be called"); } });
  assert.equal(badId.approved, false);
  assert.match(badId.error, /message id/);
  assert.equal((await readApproval({ token, channelId, messageId, approverIds: [], fetch: async () => {} })).approved, false);
});

test("replyToApproval answers the request message without pinging anyone", async () => {
  const { fetch, calls } = recordingFetch([Response.json({ id: "9" })]);
  assert.deepEqual(await replyToApproval({ token, channelId, messageId, content: "✅ `x` merged", fetch }), { ok: true });
  assert.equal(calls[0].url, `https://discord.com/api/v10/channels/${channelId}/messages`);
  assert.deepEqual(calls[0].body, {
    content: "✅ `x` merged",
    message_reference: { message_id: messageId, fail_if_not_exists: false },
    allowed_mentions: { parse: [] }
  });
  const failed = await replyToApproval({ token, channelId, messageId, content: "hi", fetch: async () => new Response(null, { status: 500 }) });
  assert.deepEqual(failed, { ok: false, error: "Discord returned HTTP 500" });
});

test("createDiscordApprovals is disabled unless token, channel and approvers are all set", async () => {
  const never = async () => { throw new Error("must not be called"); };
  for (const settings of [
    {}, { token, channelId }, { token, approverIds: owner }, { channelId, approverIds: owner },
    { token: " ", channelId, approverIds: owner }, { token, channelId, approverIds: " , " }
  ]) {
    assert.deepEqual(createDiscordApprovals({ ...settings, fetch: never }), { enabled: false });
  }
  for (const settings of [{ token, channelId: "general", approverIds: owner }, { token, channelId, approverIds: `${owner}, alice` }]) {
    assert.throws(() => createDiscordApprovals(settings), (error) => {
      assert.ok(error instanceof TypeError);
      assertNoToken(error.message);
      return true;
    });
  }

  const { fetch, calls } = recordingFetch([
    Response.json({ id: messageId }), new Response(null, { status: 204 }),
    Response.json([{ id: bot, bot: true }, { id: owner }]),
    Response.json({ id: "9" })
  ]);
  const approvals = createDiscordApprovals({ token: ` ${token} `, channelId, approverIds: ` ${owner} ,${bot}`, fetch });
  assert.equal(approvals.enabled, true);
  assert.deepEqual(approvals.approverIds, [owner, bot]);
  assertNoToken(approvals);
  assert.equal(await approvals.request({ flag: "legacy_tax_table", keep: false, files: [] }), messageId);
  assert.deepEqual(await approvals.read(messageId), { approved: true, approvedBy: owner });
  assert.deepEqual(await approvals.reply(messageId, "merged"), { ok: true });
  assert.ok(calls.every(({ init }) => init.headers.authorization === `Bot ${token}`));
  assert.equal(calls[0].body.embeds[0].fields[1].value, "No code mentions it on main.");
});
