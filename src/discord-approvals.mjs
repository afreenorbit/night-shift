// Flag retirements approved with a ✅ reaction in the team's Discord channel. Discord's REST API v10 only
// (no gateway), through the global fetch, which tests replace. The bot token is a secret: it only ever goes
// into the Authorization header, and no returned value, error message or log line contains it.
import { COLORS, clip, discardBody, retryAfterMs } from "./discord.mjs";
import { planFlags } from "./flag-plan.mjs";

const apiBase = "https://discord.com/api/v10";
const checkMark = "%E2%9C%85"; // ✅, URL-encoded for the reactions endpoints
const requestTimeoutMs = 10_000;
const snowflake = /^\d{1,20}$/;
const userAgent = "DiscordBot (https://github.com/afreenorbit/night-shift, 0.1.0)";
export const APPROVE_TEXT = "React ✅ to approve tonight's cleanup. Only listed approvers count.";

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Flags a product owner could approve in Discord: Boolean, not yet approved in approvals.json, the same
 * state in every environment with no segment or identity overrides, and not a `guildgate_` control flag.
 * Returns `[{ name, keep }]` sorted by name. Throws a TypeError for a malformed envelope, like planFlags.
 */
export function findRetirementCandidates(approvals) {
  const unapproved = new Set();
  const flags = approvals?.flags;
  const asIfApproved = Array.isArray(flags)
    ? flags.map((flag) => {
      if (typeof flag !== "object" || flag === null || flag.retirementApproved === true) return flag;
      unapproved.add(flag.name);
      return { ...flag, retirementApproved: true, approvedAfterMinutes: 0 };
    })
    : flags;
  // planFlags applies every other rule (Boolean, valid unique name, agreeing states, no overrides, guildgate_).
  const { due } = planFlags({ ...approvals, flags: asIfApproved }, { minutesSinceStart: 0 });
  return due.filter(({ name }) => unapproved.has(name)).map(({ name, keep, legacyTests }) => ({ name, keep, ...(legacyTests ? { legacyTests } : {}) }));
}

/** One Discord API call. Waits `retry_after` once on HTTP 429. Never throws; errors never carry the token. */
async function discordRequest({ token, method, path, body, fetch: request, sleep }) {
  try {
    for (let attempt = 0; ; attempt += 1) {
      let response;
      try {
        response = await request(`${apiBase}${path}`, {
          method,
          headers: {
            authorization: `Bot ${token}`,
            "user-agent": userAgent,
            ...(body === undefined ? {} : { "content-type": "application/json" })
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(requestTimeoutMs)
        });
      } catch {
        // The error may echo the request, headers included, so it is not passed on.
        return { ok: false, error: "Discord could not be reached" };
      }
      if (response.status === 429 && attempt === 0) {
        await sleep(await retryAfterMs(response));
        continue;
      }
      if (!response.ok) {
        await discardBody(response);
        return {
          ok: false,
          status: response.status,
          error: response.status === 429 ? "Discord is still rate limiting after one retry" : `Discord returned HTTP ${response.status}`
        };
      }
      if (response.status === 204) return { ok: true, data: null };
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      return { ok: true, data };
    }
  } catch {
    return { ok: false, error: "the Discord request failed" };
  }
}

function requireToken(token) {
  if (typeof token !== "string" || token.trim() === "") throw new TypeError("a Discord bot token is required");
}

function requireId(value, what) {
  if (typeof value !== "string" || !snowflake.test(value)) throw new TypeError(`${what} must be a Discord id (digits only)`);
}

function keptText(keep) {
  return keep
    ? "**on**: the code behind the flag stays, the old off path goes"
    : "**off**: the code behind the flag goes, the current off path stays";
}

function filesText(files) {
  const list = [...new Set((files ?? []).map((file) => String(file)).filter(Boolean))];
  if (list.length === 0) return "No code mentions it on main.";
  const lines = [];
  let length = 0;
  for (const file of list) {
    const line = `\`${file}\``;
    if (length + line.length + 1 > 950) {
      lines.push(`and ${list.length - lines.length} more`);
      break;
    }
    lines.push(line);
    length += line.length + 1;
  }
  return lines.join("\n");
}

/** The approval card for one flag. */
export function approvalEmbed({ flag, keep, files }) {
  return {
    title: clip(`Retire \`${flag}\`?`, 256),
    color: COLORS.info,
    fields: [
      { name: "Kept behaviour", value: keptText(keep) },
      { name: "Files that use it", value: filesText(files) },
      { name: "Approve", value: APPROVE_TEXT }
    ]
  };
}

/**
 * Posts the approval request for `flag` to the channel and adds the ✅ reaction itself, so approvers only
 * have to click it. Returns the message id. Throws an Error (without the token) when the message could not
 * be posted; a failed reaction is not an error, since approvers can still add ✅ themselves.
 */
export async function requestApproval({ token, channelId, flag, keep, files = [], fetch: request = globalThis.fetch, sleep = defaultSleep }) {
  requireToken(token);
  requireId(channelId, "the channel id");
  if (typeof flag !== "string" || flag.trim() === "") throw new TypeError("a flag name is required");
  const posted = await discordRequest({
    token, method: "POST", path: `/channels/${channelId}/messages`, fetch: request, sleep,
    body: { embeds: [approvalEmbed({ flag, keep, files })], allowed_mentions: { parse: [] } }
  });
  const messageId = posted.ok && typeof posted.data?.id === "string" ? posted.data.id : null;
  if (!messageId || !snowflake.test(messageId)) {
    throw new Error(`the approval request was not posted: ${posted.error ?? "Discord returned no message id"}`);
  }
  await discordRequest({
    token, method: "PUT", path: `/channels/${channelId}/messages/${messageId}/reactions/${checkMark}/@me`, fetch: request, sleep
  });
  return messageId;
}

/**
 * Reads the ✅ reactions on an approval request. `{ approved: true, approvedBy }` only when a user listed in
 * `approverIds` (and not a bot, so never our own reaction) reacted. Never throws: a failure returns
 * `{ approved: false, approvedBy: null, error }`.
 */
export async function readApproval({ token, channelId, messageId, approverIds, fetch: request = globalThis.fetch, sleep = defaultSleep }) {
  try {
    requireToken(token);
    requireId(channelId, "the channel id");
    requireId(messageId, "the message id");
  } catch (error) {
    return { approved: false, approvedBy: null, error: error.message };
  }
  const approvers = new Set((approverIds ?? []).map((id) => String(id).trim()).filter((id) => snowflake.test(id)));
  if (approvers.size === 0) return { approved: false, approvedBy: null, error: "no approver ids are configured" };
  const result = await discordRequest({
    token, method: "GET", path: `/channels/${channelId}/messages/${messageId}/reactions/${checkMark}?limit=100`, fetch: request, sleep
  });
  if (!result.ok) return { approved: false, approvedBy: null, error: result.error };
  if (!Array.isArray(result.data)) return { approved: false, approvedBy: null, error: "Discord returned an unexpected reaction list" };
  const approver = result.data.find((user) => user && typeof user.id === "string" && user.bot !== true && approvers.has(user.id));
  return approver ? { approved: true, approvedBy: approver.id } : { approved: false, approvedBy: null };
}

/** Replies to an approval request (a merge or a block). Never throws: `{ ok }` or `{ ok: false, error }`. */
export async function replyToApproval({ token, channelId, messageId, content, fetch: request = globalThis.fetch, sleep = defaultSleep }) {
  try {
    requireToken(token);
    requireId(channelId, "the channel id");
    requireId(messageId, "the message id");
  } catch (error) {
    return { ok: false, error: error.message };
  }
  const text = clip(String(content ?? "").trim(), 2000);
  if (!text) return { ok: false, error: "Nothing to post" };
  const result = await discordRequest({
    token, method: "POST", path: `/channels/${channelId}/messages`, fetch: request, sleep,
    body: {
      content: text,
      message_reference: { message_id: messageId, fail_if_not_exists: false },
      allowed_mentions: { parse: [] }
    }
  });
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

function parseApproverIds(value) {
  const list = Array.isArray(value) ? value : String(value ?? "").split(",");
  return list.map((id) => String(id).trim()).filter(Boolean);
}

/**
 * The supervisor's Discord approvals: `{ enabled, request({ flag, keep, files }), read(messageId),
 * reply(messageId, content) }`. Disabled unless the token, the channel id and at least one approver id are
 * all given (`approverIds` is an array or a comma-separated string). Malformed ids throw a TypeError that
 * names the setting, never the token.
 */
export function createDiscordApprovals({ token, channelId, approverIds, fetch: request = globalThis.fetch, sleep = defaultSleep } = {}) {
  const ids = parseApproverIds(approverIds);
  const blank = (value) => typeof value !== "string" || value.trim() === "";
  if (blank(token) || blank(channelId) || ids.length === 0) return { enabled: false };
  const channel = channelId.trim();
  const secret = token.trim();
  if (!snowflake.test(channel)) throw new TypeError("DISCORD_CHANNEL_ID must be a Discord channel id (digits only)");
  if (!ids.every((id) => snowflake.test(id))) {
    throw new TypeError("DISCORD_APPROVER_IDS must be Discord user ids (digits), separated by commas");
  }
  const common = { token: secret, channelId: channel, fetch: request, sleep };
  return {
    enabled: true,
    approverIds: [...ids],
    request: ({ flag, keep, files }) => requestApproval({ ...common, flag, keep, files }),
    read: (messageId) => readApproval({ ...common, messageId, approverIds: ids }),
    reply: (messageId, content) => replyToApproval({ ...common, messageId, content })
  };
}
