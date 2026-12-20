const maxMessageLength = 2000;
const requestTimeoutMs = 10_000;
const defaultRetryAfterSeconds = 1;
const maxRetryAfterSeconds = 60;
const username = "Night Shift";
const webhookHosts = new Set(["discord.com", "discordapp.com"]);
const webhookPath = /^\/api\/webhooks\/[^/]+\/[^/]+\/?$/;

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

async function discardBody(response) {
  try {
    await response.body?.cancel();
  } catch {
    // The body is not needed; failing to release it early is harmless.
  }
}

async function retryAfterMs(response) {
  let seconds;
  try {
    seconds = Number((await response.json())?.retry_after);
  } catch {
    seconds = Number(response.headers?.get?.("retry-after"));
  }
  if (!Number.isFinite(seconds) || seconds < 0) seconds = defaultRetryAfterSeconds;
  return Math.min(seconds, maxRetryAfterSeconds) * 1000;
}

/**
 * Posts to a Discord webhook. Disabled when no URL is configured.
 * `post` never throws, and no returned reason or thrown message contains the webhook URL (a secret).
 */
export function createDiscordNotifier({ webhookUrl, fetch: request = globalThis.fetch, sleep = defaultSleep } = {}) {
  if (webhookUrl === undefined || webhookUrl === null || (typeof webhookUrl === "string" && webhookUrl.trim() === "")) {
    return { enabled: false, post: async () => ({ ok: true, skipped: true }) };
  }
  if (!isWebhookUrl(webhookUrl)) {
    throw new TypeError(
      "Discord webhook URL must start with https://discord.com/api/webhooks/ or https://discordapp.com/api/webhooks/"
    );
  }

  async function postOne(content) {
    for (let attempt = 0; ; attempt += 1) {
      let response;
      try {
        response = await request(webhookUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username, content }),
          signal: AbortSignal.timeout(requestTimeoutMs)
        });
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
        const result = await postOne(messages[index]);
        if (!result.ok) return { ...result, sent: index };
      }
      return { ok: true, messages: messages.length };
    } catch {
      return { ok: false, reason: "Posting to Discord failed" };
    }
  }

  return { enabled: true, post };
}

function splitRow(line) {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  const cells = [];
  let cell = "";
  for (let index = 0; index < row.length; index += 1) {
    if (row[index] === "\\" && row[index + 1] === "|") {
      cell += "|";
      index += 1;
    } else if (row[index] === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += row[index];
    }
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

/**
 * Discord does not render markdown tables: each table row becomes a bullet
 * (`- col1: v1 · col2: v2`). Everything else, including tables inside code fences, is left alone.
 */
export function markdownForDiscord(markdown) {
  const lines = String(markdown ?? "").split("\n");
  const out = [];
  let fence = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].replace(/\r$/, "");
    if (fence !== null) {
      const close = fenceClose.exec(line);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      out.push(lines[index]);
      continue;
    }
    const open = fenceOpen.exec(line);
    if (open) {
      fence = open[1];
      out.push(lines[index]);
      continue;
    }
    if (isTableRow(line) && index + 1 < lines.length) {
      const header = splitRow(line);
      if (isDelimiterRow(lines[index + 1].replace(/\r$/, ""), header.length)) {
        let end = index + 2;
        const bullets = [];
        while (end < lines.length && isTableRow(lines[end].replace(/\r$/, ""))) {
          const bullet = rowAsBullet(header, splitRow(lines[end].replace(/\r$/, "")));
          if (bullet) bullets.push(bullet);
          end += 1;
        }
        if (end > index + 2) {
          out.push(...bullets);
          index = end - 1;
          continue;
        }
      }
    }
    out.push(lines[index]);
  }
  return out.join("\n");
}
