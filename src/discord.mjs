import { readFile } from "node:fs/promises";

const maxMessageLength = 2000;
const requestTimeoutMs = 10_000;
const uploadTimeoutMs = 60_000;
const maxAttachments = 4;
const defaultRetryAfterSeconds = 1;
const maxRetryAfterSeconds = 60;
const username = "Night Shift";
const webhookHosts = new Set(["discord.com", "discordapp.com"]);
const webhookPath = /^\/api\/webhooks\/[^/]+\/[^/]+\/?$/;

/**
 * Card colours: green merged, amber blocked or held, red failed or restarted, blue shift news. The morning
 * report is green when nothing needs a human and amber otherwise.
 */
export const COLORS = Object.freeze({ merged: 0x2ecc71, held: 0xf1c40f, failed: 0xe74c3c, info: 0x3498db });

// Discord's embed limits (https://discord.com/developers/docs/resources/message#embed-object-embed-limits).
const embedLimits = { title: 256, description: 4096, fields: 25, fieldName: 256, fieldValue: 1024, footer: 2048, total: 6000 };

/** The SonarQube Cloud new-code summary of `branch`. */
export function sonarBranchUrl(projectKey, branch) {
  const encode = (value) => encodeURIComponent(String(value)).replaceAll("%2F", "/");
  return `https://sonarcloud.io/summary/new_code?id=${encode(projectKey)}&branch=${encode(branch)}`;
}

/** The SonarQube Cloud summary of a pull request. */
export function sonarPullRequestUrl(projectKey, number) {
  return `https://sonarcloud.io/summary/new_code?id=${encodeURIComponent(String(projectKey))}&pullRequest=${encodeURIComponent(String(number))}`;
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isWebhookUrl(value) {
  if (typeof value !== "string") return false;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === "https:"
    && webhookHosts.has(url.hostname)
    && url.port === ""
    && url.username === ""
    && url.password === ""
    && webhookPath.test(url.pathname);
}

/** Cuts a line longer than `limit` into pieces, never between the halves of a surrogate pair. */
function hardSplit(line, limit) {
  const pieces = [];
  let rest = line;
  while (rest.length > limit) {
    let cut = limit;
    const code = rest.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  pieces.push(rest);
  return pieces;
}

/** Splits text into messages of at most `limit` characters, on line boundaries where possible. */
function splitMessage(text, limit = maxMessageLength) {
  if (text.length <= limit) return [text];
  const chunks = [];
  let current = null;
  for (const line of text.split("\n")) {
    for (const piece of line.length > limit ? hardSplit(line, limit) : [line]) {
      if (current === null) {
        current = piece;
      } else if (current.length + 1 + piece.length <= limit) {
        current += `\n${piece}`;
      } else {
        chunks.push(current);
        current = piece;
      }
    }
  }
  if (current !== null) chunks.push(current);
  // Discord rejects blank messages, so a chunk of only blank lines is dropped.
  return chunks.filter((chunk) => chunk.trim() !== "");
}

export async function discardBody(response) {
  try {
    await response.body?.cancel();
  } catch {
    // The body is not needed; failing to release it early is harmless.
  }
}

/** How long Discord asks us to wait after a 429, from `retry_after` (seconds) in the body or the header. */
export async function retryAfterMs(response) {
  let seconds;
  try {
    seconds = Number((await response.json())?.retry_after);
  } catch {
    seconds = Number(response.headers?.get?.("retry-after"));
  }
  if (!Number.isFinite(seconds) || seconds < 0) seconds = defaultRetryAfterSeconds;
  return Math.min(seconds, maxRetryAfterSeconds) * 1000;
}

/** `text` cut to `limit` characters with an ellipsis, never between the halves of a surrogate pair. */
export function clip(text, limit) {
  const flat = String(text ?? "");
  return flat.length > limit ? `${hardSplit(flat, limit - 1)[0]}…` : flat;
}

function isLinkUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function embedSize(embed) {
  return (embed.title?.length ?? 0) + (embed.description?.length ?? 0) + (embed.footer?.text.length ?? 0) +
    (embed.fields ?? []).reduce((sum, field) => sum + field.name.length + field.value.length, 0);
}

/**
 * Turns one card into Discord embeds within Discord's limits: a description over 4096 characters is split
 * over several embeds (the title and link on the first; the fields and footer on the last, or on one more
 * embed when they would not fit). Bad colours and links are left out. Returns [] when there is nothing to show.
 */
export function buildEmbeds({ title, description, color, fields, url, footer } = {}) {
  const head = {};
  const cleanTitle = clip(String(title ?? "").trim(), embedLimits.title);
  if (cleanTitle) head.title = cleanTitle;
  if (isLinkUrl(url)) head.url = url;
  const colour = Number.isInteger(color) && color >= 0 && color <= 0xffffff ? { color } : {};
  const cleanFields = (Array.isArray(fields) ? fields : [])
    .filter((field) => field && String(field.name ?? "").trim() && String(field.value ?? "").trim())
    .slice(0, embedLimits.fields)
    .map((field) => ({
      name: clip(String(field.name).trim(), embedLimits.fieldName),
      value: clip(String(field.value).trim(), embedLimits.fieldValue),
      ...(field.inline ? { inline: true } : {})
    }));
  const footerText = clip(String(footer ?? "").trim(), embedLimits.footer);
  const chunks = String(description ?? "").trim() === "" ? [] : splitMessage(String(description), embedLimits.description);

  const embeds = chunks.map((chunk, index) => ({ ...(index === 0 ? head : {}), ...colour, description: chunk }));
  if (embeds.length === 0 && (head.title || cleanFields.length || footerText)) embeds.push({ ...head, ...colour });
  if (embeds.length === 0) return [];
  const tail = {};
  if (cleanFields.length) tail.fields = cleanFields;
  if (footerText) tail.footer = { text: footerText };
  const last = embeds.at(-1);
  if (embedSize({ ...last, ...tail }) <= embedLimits.total) {
    Object.assign(last, tail);
  } else {
    const extra = { ...colour, ...tail };
    while (extra.fields?.length && embedSize(extra) > embedLimits.total) extra.fields.pop();
    if (extra.fields?.length === 0) delete extra.fields;
    if (extra.fields || extra.footer) embeds.push(extra);
  }
  return embeds;
}

/**
 * Posts to a Discord webhook. Disabled when no URL is configured.
 * `post`, `postEmbed` and `postFiles` never throw, and no returned reason or thrown message contains the webhook
 * URL (a secret).
 */
export function createDiscordNotifier({ webhookUrl, fetch: request = globalThis.fetch, sleep = defaultSleep } = {}) {
  if (webhookUrl === undefined || webhookUrl === null || (typeof webhookUrl === "string" && webhookUrl.trim() === "")) {
    const skipped = async () => ({ ok: true, skipped: true });
    return { enabled: false, post: skipped, postEmbed: skipped, postFiles: skipped };
  }
  if (!isWebhookUrl(webhookUrl)) {
    throw new TypeError(
      "Discord webhook URL must start with https://discord.com/api/webhooks/ or https://discordapp.com/api/webhooks/"
    );
  }

  async function postOne(payload) {
    return send(() => ({
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, ...payload }),
      signal: AbortSignal.timeout(requestTimeoutMs)
    }));
  }

  // One request, retried once after a 429; `init()` builds each attempt's headers, body and signal.
  async function send(init) {
    for (let attempt = 0; ; attempt += 1) {
      let response;
      try {
        response = await request(webhookUrl, { method: "POST", ...init() });
      } catch {
        // The error may carry the URL in its message or cause, so it is not passed on.
        return { ok: false, reason: "Discord could not be reached" };
      }
      if (response.ok) {
        await discardBody(response);
        return { ok: true };
      }
      if (response.status === 429 && attempt === 0) {
        await sleep(await retryAfterMs(response));
        continue;
      }
      await discardBody(response);
      return {
        ok: false,
        reason: response.status === 429
          ? "Discord is still rate limiting after one retry"
          : `Discord returned HTTP ${response.status}`
      };
    }
  }

  async function post(content) {
    try {
      const text = typeof content === "string" ? content : String(content ?? "");
      const messages = splitMessage(text);
      if (messages.length === 0 || text.trim() === "") return { ok: false, reason: "Nothing to post" };
      for (let index = 0; index < messages.length; index += 1) {
        const result = await postOne({ content: messages[index] });
        if (!result.ok) return { ...result, sent: index };
      }
      return { ok: true, messages: messages.length };
    } catch {
      return { ok: false, reason: "Posting to Discord failed" };
    }
  }

  /**
   * Posts a card: `{ title, description, color, fields: [{ name, value, inline }], url, footer }`. A long
   * description becomes several cards, one message each. Never throws, like `post`.
   */
  async function postEmbed(card) {
    try {
      const embeds = buildEmbeds(card);
      if (embeds.length === 0) return { ok: false, reason: "Nothing to post" };
      for (let index = 0; index < embeds.length; index += 1) {
        const result = await postOne({ embeds: [embeds[index]] });
        if (!result.ok) return { ...result, sent: index };
      }
      return { ok: true, messages: embeds.length };
    } catch {
      return { ok: false, reason: "Posting to Discord failed" };
    }
  }

  /**
   * Posts one message with up to four attachments: `{ content, files: [{ path, name }] }`, as
   * multipart/form-data with `payload_json` and `files[n]`. Never throws, like `post`.
   */
  async function postFiles({ content, files } = {}) {
    try {
      const wanted = (Array.isArray(files) ? files : []).slice(0, maxAttachments);
      if (wanted.length === 0) return { ok: false, reason: "Nothing to post" };
      const attachments = [];
      for (const { path, name } of wanted) {
        try {
          attachments.push({ name, blob: new Blob([await readFile(path)]) });
        } catch {
          return { ok: false, reason: `Could not read the attachment ${name}` };
        }
      }
      const payload = JSON.stringify({
        username,
        content: clip(content, maxMessageLength),
        attachments: attachments.map(({ name }, id) => ({ id, filename: name }))
      });
      const result = await send(() => {
        // fetch sets the multipart content type and its boundary from the form itself.
        const body = new FormData();
        body.append("payload_json", payload);
        attachments.forEach(({ name, blob }, index) => body.append(`files[${index}]`, blob, name));
        return { body, signal: AbortSignal.timeout(uploadTimeoutMs) };
      });
      return result.ok ? { ok: true, files: attachments.length } : result;
    } catch {
      return { ok: false, reason: "Posting to Discord failed" };
    }
  }

  return { enabled: true, post, postEmbed, postFiles };
}

function splitRow(line) {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  const cells = [];
  let cell = "";
  let index = 0;
  while (index < row.length) {
    if (row[index] === "\\" && row[index + 1] === "|") {
      cell += "|";
      index += 2;
      continue;
    }
    if (row[index] === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += row[index];
    }
    index += 1;
  }
  cells.push(cell.trim());
  return cells;
}

const delimiterCell = /^:?-+:?$/;
const fenceOpen = /^ {0,3}(`{3,}|~{3,})/;
const fenceClose = /^ {0,3}(`{3,}|~{3,})\s*$/;
const indentedCode = /^( {4}|\t)/;

function isTableRow(line) {
  return line.includes("|") && line.trim() !== "" && !indentedCode.test(line) && !fenceOpen.test(line);
}

function isDelimiterRow(line, columns) {
  if (!isTableRow(line)) return false;
  const cells = splitRow(line);
  return cells.length === columns && cells.every((cell) => delimiterCell.test(cell));
}

function rowAsBullet(header, cells) {
  const parts = header
    .map((name, index) => [name, cells[index] ?? ""])
    .filter(([, value]) => value !== "")
    .map(([name, value]) => (name ? `${name}: ${value}` : value));
  return parts.length ? `- ${parts.join(" · ")}` : null;
}

/** The table starting at `lines[index]` as bullets plus the index after its last row, or null when none starts there. */
function tableAt(lines, index) {
  const line = lines[index].replace(/\r$/, "");
  if (!isTableRow(line) || index + 1 >= lines.length) return null;
  const header = splitRow(line);
  if (!isDelimiterRow(lines[index + 1].replace(/\r$/, ""), header.length)) return null;
  let end = index + 2;
  const bullets = [];
  while (end < lines.length && isTableRow(lines[end].replace(/\r$/, ""))) {
    const bullet = rowAsBullet(header, splitRow(lines[end].replace(/\r$/, "")));
    if (bullet) bullets.push(bullet);
    end += 1;
  }
  return end > index + 2 ? { bullets, end } : null;
}

/**
 * Discord does not render markdown tables: each table row becomes a bullet
 * (`- col1: v1 · col2: v2`). Everything else, including tables inside code fences, is left alone.
 */
export function markdownForDiscord(markdown) {
  const lines = String(markdown ?? "").split("\n");
  const out = [];
  let fence = null;
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].replace(/\r$/, "");
    const table = fence === null ? tableAt(lines, index) : null;
    if (table) {
      out.push(...table.bullets);
      index = table.end;
      continue;
    }
    if (fence === null) {
      const open = fenceOpen.exec(line);
      if (open) fence = open[1];
    } else {
      const close = fenceClose.exec(line);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
    }
    out.push(lines[index]);
    index += 1;
  }
  return out.join("\n");
}
