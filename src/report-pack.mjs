// The morning report in more formats, all from one run record: an email digest, a one-page dashboard, a voice
// note and a comic strip. Every format is rendered from `reportFacts`, which reuses the morning report's own
// helpers, so they all tell the same story as runs/<shift>/morning-report.md, including what went wrong.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sonarPullRequestUrl } from "./discord.mjs";
import {
  ALREADY_REMOVED, commitUrl, findPauses, flagEntries, handoverCard, jobEntries, localTime, mainGateAsk, needsHumanReason,
  pendingApprovals, prOf, readDiscordApprovals, reportUrl, whatWentWrong, withStopTimes
} from "./morning-report.mjs";

const DEFAULT_PROJECT_KEY = "afreenorbit_night-shift";
const VOICE_WORD_LIMIT = 70;

const NOTHING_WRONG = "Nothing went wrong.";
const NOTHING_NEEDED = "Nothing is waiting for you.";
const NOTHING_MERGED = "No change was merged.";

// ---------------------------------------------------------------------------------------------------------------
// Facts

/** Each `[text](url)` in `string` replaced by `replace(text, url)`; where that returns null, it stays as written. */
function replaceLinks(string, replace) {
  let result = "";
  let copied = 0;
  let from = 0;
  for (;;) {
    const open = string.indexOf("[", from);
    const middle = open === -1 ? -1 : string.indexOf("]", open + 1);
    if (middle === -1) break;
    // Every `[` before this `]` would end its text here, so none of them needs another look.
    from = middle + 1;
    if (string[from] !== "(") continue;
    const close = string.indexOf(")", from + 1);
    if (close === -1) break;
    const replacement = replace(string.slice(open + 1, middle), string.slice(from + 1, close));
    if (replacement === null) continue;
    result += string.slice(copied, open) + replacement;
    copied = close + 1;
    from = copied;
  }
  return result + string.slice(copied);
}

/** Markdown links and code ticks as plain words. */
export function plain(markdown) {
  return replaceLinks(String(markdown ?? ""), (text) => text).replaceAll("`", "");
}

/** `text` without its trailing dots and whitespace. */
export function noStop(text) {
  const string = String(text);
  let end = string.length;
  while (end > 0 && /[.\s]/.test(string[end - 1])) end -= 1;
  return string.slice(0, end);
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function isStuck(row) {
  return row.outcome === "blocked" || row.outcome === "failed";
}

/** The flag or job and, for a janitor job, its earlier attempts. */
function attemptsOf(entry) {
  return [...(entry.earlierAttempts ?? []), entry];
}

function rowFor(kind, entry, projectKey, repository) {
  const result = entry.result ?? {};
  const pr = prOf(entry);
  const sha = result.merge?.status === "merged" ? result.merge.sha ?? null : null;
  const sentBack = (result.publish?.history ?? []).filter((round) => round.fix && round.fix.kind !== "ci");
  let rules = [];
  if (entry.state === "merged") {
    rules = kind === "job"
      ? (result.fixedIssues ?? []).map((issue) => issue.rule)
      : sentBack.flatMap((round) => round.issueRules ?? []);
  }
  let reason = null;
  if (entry.state === "blocked" || entry.state === "failed") reason = plain(needsHumanReason(entry));
  else if (entry.state === "skipped") reason = entry.reason ?? "no reason recorded";
  return {
    name: entry.name,
    kind,
    outcome: entry.state,
    // A blocked change whose merge was held is what people call "held".
    label: entry.state === "blocked" && result.merge?.status === "held" ? "held" : entry.state,
    reason,
    cause: entry.state === "blocked" || entry.state === "failed" ? causeOf(result) : null,
    branch: result.branch ?? result.publish?.branch ?? `night-shift/${entry.name}`,
    prNumber: pr?.number ?? null,
    prUrl: pr?.url ?? null,
    commitSha: sha,
    commitUrl: sha ? commitUrl(sha, repository) : null,
    sonarUrl: pr ? sonarPullRequestUrl(projectKey, pr.number) : null,
    sessions: [...new Set(attemptsOf(entry).flatMap((attempt) =>
      attempt.result?.publish?.sessions ?? attempt.result?.build?.tirionSessions ?? []))],
    fixRounds: result.publish?.fixRounds ?? 0,
    sentBack: sentBack.length > 0,
    rulesFixed: [...new Set(rules.filter(Boolean))],
    queuedAt: entry.queuedAt ?? null,
    startedAt: entry.startedAt ?? null,
    finishedAt: entry.finishedAt ?? null
  };
}

/** Why a change got stuck, in words that can be read aloud (the exact reason is in `row.reason`). */
function causeOf(result) {
  if (result.error) return "our workflow stopped early";
  if (result.build && result.build.status !== "ready") return "Tirion could not produce a clean change";
  const publish = result.publish;
  if (publish?.ci?.status === "failed" && !publish.ci.sonarGateOnly) return "GitHub Actions failed";
  if (publish?.status === "timed_out") return "the analysis never finished in time";
  if (publish?.gate?.status === "failed" || (publish?.issues?.length ?? 0) > 0) return "SonarQube still had open issues";
  return "it could not be merged safely";
}

/** How often each kind of trouble happened, counted from the recorded rounds. */
function problemCounts(state, entries, rows) {
  const results = entries.flatMap((entry) => attemptsOf(entry).map((attempt) => attempt.result ?? {}));
  const publishRounds = results.flatMap((result) => result.publish?.history ?? []);
  const tirionRuns = [
    ...results.flatMap((result) => result.build?.history ?? []).map((round) => round.tirion),
    ...publishRounds.map((round) => round.fix?.tirion)
  ].filter(Boolean);
  return {
    held: rows.filter((row) => row.outcome === "blocked").length,
    failed: rows.filter((row) => row.outcome === "failed").length,
    restarts: (state.restarts ?? []).length,
    pauses: findPauses(state).length,
    sonarRejections: publishRounds.filter((round) => round.gate && (round.gate !== "passed" || (round.issues ?? 0) > 0)).length,
    fixRounds: publishRounds.filter((round) => round.fix).length,
    tirionIncomplete: tirionRuns.filter((tirion) => tirion.status !== "succeeded").length,
    checkErrors: (state.checks ?? []).filter((check) => check.error).length
  };
}

function outcomeCounts(rows) {
  const count = (test) => rows.filter(test).length;
  return {
    merged: count((row) => row.outcome === "merged"),
    held: count((row) => row.outcome === "blocked"),
    failed: count((row) => row.outcome === "failed"),
    skipped: count((row) => row.outcome === "skipped"),
    unfinished: count((row) => row.outcome === "queued" || row.outcome === "running")
  };
}

/** The facts every format uses, built only from `shift.json` (`state`) and `discord-approvals.json`. */
export function reportFacts(state, { discordApprovals, now = Date.now() } = {}) {
  const projectKey = state.sonarProjectKey ?? DEFAULT_PROJECT_KEY;
  const flags = flagEntries(state);
  const jobs = jobEntries(state);
  const flagRows = flags.map((entry) => rowFor("flag", entry, projectKey, state.githubRepository));
  const jobRows = jobs.map((entry) => rowFor("job", entry, projectKey, state.githubRepository));
  const rows = [...flagRows, ...jobRows];
  const handover = handoverCard(state, { discordApprovals, now });

  const endedAt = state.finishedAt ?? state.updatedAt ?? state.startedAt;
  const span = Date.parse(endedAt) - Date.parse(state.startedAt);
  const pausedMs = findPauses(state).reduce((sum, { from, to }) => sum + to - from, 0);
  const activeHours = Number.isNaN(span) ? 0 : Math.max(0, (span - pausedMs) / 3_600_000);

  const stuck = rows.filter(isStuck);
  const entries = [...flags, ...jobs];
  // The stuck changes come first with their reason; the report's own lines that only repeat it are dropped.
  const repeats = (line) => entries.some((entry) => (entry.state === "blocked" || entry.state === "failed")
    && line.startsWith(`\`${entry.name}\`: `) && line.includes(needsHumanReason(entry)));
  const unfinished = rows.filter((row) => row.outcome === "queued" || row.outcome === "running");
  const wentWrong = [
    ...stuck.map((row) => `${row.name} ${row.label === "failed" ? "failed" : `was ${row.label}`}: ${noStop(row.reason)}.`),
    ...whatWentWrong(state, flags, jobs, discordApprovals).filter((line) => !repeats(line)).map(plain),
    ...(unfinished.length > 0 ? [`Not finished: ${unfinished.map((row) => `${row.name} (${row.outcome})`).join(", ")}.`] : [])
  ];
  const gateAsk = mainGateAsk(state);
  const needsYou = [
    ...(gateAsk ? [{
      name: "main", pending: false, gate: true, prNumber: null, prUrl: null,
      text: `${gateAsk.charAt(0).toUpperCase()}${gateAsk.slice(1)}: no new flag starts while it fails.`
    }] : []),
    ...stuck.map((row) => ({
      name: row.name, pending: false, prNumber: row.prNumber, prUrl: row.prUrl,
      text: `${row.name} (${row.label}): ${noStop(row.reason)}. Branch: ${row.branch}.`
    })),
    ...pendingApprovals(state, discordApprovals).map((name) => ({
      name, pending: true, prNumber: null, prUrl: null, text: `${name}: react ✅ in #night-shift to approve retiring it.`
    }))
  ];

  return {
    shiftId: state.shiftId,
    startedAt: state.startedAt,
    endedAt,
    finished: Boolean(state.finishedAt),
    startTime: localTime(state.startedAt),
    endTime: localTime(endedAt),
    activeHours: Number(activeHours.toFixed(1)),
    generatedAt: new Date(now).toISOString(),
    greeting: handover.greeting,
    bullets: handover.bullets,
    needsHuman: handover.needsHuman,
    counts: outcomeCounts(rows),
    flagCounts: outcomeCounts(flagRows),
    jobCounts: outcomeCounts(jobRows),
    checks: (state.checks ?? []).length,
    restarts: (state.restarts ?? []).length,
    mainGate: state.mainGate?.status ?? "unknown",
    rows,
    problems: problemCounts(state, entries, rows),
    wentWrong,
    needsYou,
    reportUrl: reportUrl(state.shiftId, state.githubRepository)
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Email digest

/** Text made safe for HTML and XML; control characters XML cannot hold are dropped. */
function escapeXml(value) {
  return String(value ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function link(url, text, style) {
  if (!/^https?:\/\//.test(url ?? "")) return escapeXml(text);
  return `<a href="${escapeXml(url)}" style="${style}">${escapeXml(text)}</a>`;
}

/** A line of the handover card as HTML: its Markdown links become links, its code ticks are dropped. */
function markdownHtml(markdown, style) {
  return replaceLinks(escapeXml(String(markdown).replaceAll("`", "")), (text, url) =>
    (/^https?:\/\/./.test(url) && !/\s/.test(url) ? `<a href="${url}" style="${style}">${text}</a>` : null));
}

function markdownText(markdown) {
  return replaceLinks(String(markdown).replaceAll("`", ""), (text, url) =>
    (url !== "" && !/\s/.test(url) ? `${text} (${url})` : null));
}

function changeLinks(row) {
  return [
    row.prUrl ? { url: row.prUrl, text: `PR #${row.prNumber}` } : null,
    row.commitUrl ? { url: row.commitUrl, text: `commit ${row.commitSha.slice(0, 7)}` } : null,
    row.sonarUrl ? { url: row.sonarUrl, text: "SonarQube" } : null
  ].filter(Boolean);
}

/** Base64 in 76-character lines, as MIME wants it. */
function base64Lines(text) {
  return Buffer.from(text, "utf8").toString("base64").replace(/.{76}(?=.)/g, "$&\r\n");
}

function emailMessage({ subject, text, html, date }) {
  const boundary = "night-shift-report-boundary";
  // A header is ASCII only, so anything else goes as an encoded word.
  const header = /^[\x20-\x7e]*$/.test(subject) ? subject : `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
  const part = (type, body) => [
    `--${boundary}`, `Content-Type: ${type}; charset=utf-8`, "Content-Transfer-Encoding: base64", "", base64Lines(body)
  ];
  return [
    "From: Night Shift crew <night-shift@example.invalid>",
    "To: team@example.invalid",
    `Subject: ${header}`,
    `Date: ${new Date(date).toUTCString().replace("GMT", "+0000")}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    ...part("text/plain", text),
    ...part("text/html", html),
    `--${boundary}--`,
    ""
  ].join("\r\n");
}

/** The short email digest: `{ subject, html, text, eml }`. Nothing is sent. */
export function renderEmailDigest(facts) {
  const { counts } = facts;
  const subject = `Night shift ${facts.shiftId}: ${counts.merged} merged, ${counts.held} held or blocked, ${counts.failed} failed`;
  const merged = facts.rows.filter((row) => row.outcome === "merged");

  const linkStyle = "color:#3b4cc0;";
  const heading = (text) => `<h2 style="font-size:16px;margin:24px 0 8px;color:#111a3a;">${escapeXml(text)}</h2>`;
  const list = (items, empty) => (items.length === 0
    ? `<p style="margin:0;">${escapeXml(empty)}</p>`
    : `<ul style="margin:0;padding-left:20px;">${items.map((item) => `<li style="margin:0 0 6px;">${item}</li>`).join("")}</ul>`);
  const html = [
    "<!doctype html>",
    `<html lang="en"><head><meta charset="utf-8"><title>${escapeXml(subject)}</title></head>`,
    '<body style="margin:0;padding:16px;background:#ffffff;">',
    '<div style="max-width:640px;margin:0 auto;font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5;color:#222222;overflow-wrap:anywhere;">',
    `<h1 style="font-size:20px;margin:0 0 12px;color:#111a3a;">Night shift ${escapeXml(facts.shiftId)}</h1>`,
    `<p style="margin:0 0 8px;font-weight:600;">${escapeXml(facts.greeting)}</p>`,
    list(facts.bullets.map((bullet) => markdownHtml(bullet, linkStyle)), "Nothing to report."),
    heading("Every change"),
    list(merged.map((row) => `<strong>${escapeXml(row.name)}</strong>: ` +
      changeLinks(row).map(({ url, text }) => link(url, text, linkStyle)).join(" · ")), NOTHING_MERGED),
    heading("What went wrong"),
    list(facts.wentWrong.map(escapeXml), NOTHING_WRONG),
    heading("Needs you"),
    list(facts.needsYou.map((item) => escapeXml(item.text) +
      (item.prUrl ? ` ${link(item.prUrl, `PR #${item.prNumber}`, linkStyle)}` : "")), NOTHING_NEEDED),
    `<p style="margin:24px 0 0;">${link(facts.reportUrl, "Read the full morning report on GitHub", linkStyle)}</p>`,
    "</div></body></html>",
    ""
  ].join("\n");

  const bulleted = (items, empty) => (items.length === 0 ? [empty] : items.map((item) => `- ${item}`));
  const text = [
    `Night shift ${facts.shiftId}`,
    "",
    facts.greeting,
    ...bulleted(facts.bullets.map(markdownText), "Nothing to report."),
    "",
    "Every change",
    ...bulleted(merged.map((row) => `${row.name}: ${changeLinks(row).map((entry) => `${entry.text} ${entry.url}`).join(" | ")}`), NOTHING_MERGED),
    "",
    "What went wrong",
    ...bulleted(facts.wentWrong, NOTHING_WRONG),
    "",
    "Needs you",
    ...bulleted(facts.needsYou.map((item) => `${item.text}${item.prUrl ? ` PR #${item.prNumber}: ${item.prUrl}` : ""}`), NOTHING_NEEDED),
    "",
    `Full report: ${facts.reportUrl}`,
    ""
  ].join("\n");

  return { subject, html, text, eml: emailMessage({ subject, text, html, date: facts.generatedAt }) };
}

// ---------------------------------------------------------------------------------------------------------------
// Dashboard

const NIGHT = { navy: "#0b1030", panel: "#151c48", moon: "#ffd27a", mint: "#4be3a3", amber: "#ffb347", red: "#ff5d73", indigo: "#7c8cff", text: "#e8ebff", dim: "#9aa3d6" };

function outcomeColor(outcome) {
  return { merged: NIGHT.mint, blocked: NIGHT.amber, failed: NIGHT.red }[outcome] ?? NIGHT.indigo;
}

function timeline(facts) {
  const start = Date.parse(facts.startedAt);
  const span = Math.max(1, Date.parse(facts.endedAt) - start);
  const percent = (iso) => Math.min(100, Math.max(0, ((Date.parse(iso) - start) / span) * 100));
  const bar = (from, to, style) => {
    const left = percent(from);
    const width = Math.max(0.4, percent(to) - left);
    return `<div class="bar" style="left:${Math.min(left, 99.6).toFixed(2)}%;width:${width.toFixed(2)}%;${style}"></div>`;
  };
  return facts.rows.map((row) => {
    const queued = row.queuedAt;
    const bars = [];
    if (queued) bars.push(bar(queued, row.startedAt ?? row.finishedAt ?? facts.endedAt, `background:${NIGHT.indigo};opacity:.45;`));
    if (row.startedAt) bars.push(bar(row.startedAt, row.finishedAt ?? facts.endedAt, `background:${outcomeColor(row.outcome)};`));
    const times = row.startedAt
      ? `queued ${localTime(queued)}, started ${localTime(row.startedAt)}, ${row.finishedAt ? `finished ${localTime(row.finishedAt)}` : "not finished"}`
      : `${queued ? `queued ${localTime(queued)}, ` : ""}not started`;
    return `<div class="lane"><div class="who">${escapeXml(row.name)}</div><div class="track">${bars.join("")}</div><div class="when">${escapeXml(times)}</div></div>`;
  }).join("\n");
}

/** One self-contained page about the night: stat tiles, every change, what went wrong, needs you, timeline. */
export function renderDashboard(facts) {
  const { counts, jobCounts, flagCounts } = facts;
  const hasJobs = facts.rows.some((row) => row.kind === "job");
  const split = (key) => (hasJobs ? `${plural(flagCounts[key], "flag")} · ${plural(jobCounts[key], "janitor job")}` : "");
  const tile = (label, value, color, note = "") =>
    `<div class="tile"><div class="value" style="color:${color}">${escapeXml(value)}</div><div class="label">${escapeXml(label)}</div>` +
    `${note ? `<div class="note">${escapeXml(note)}</div>` : ""}</div>`;
  const gateColor = { passed: NIGHT.mint, failed: NIGHT.red }[facts.mainGate] ?? NIGHT.amber;
  const tiles = [
    tile("merged", counts.merged, NIGHT.mint, split("merged")),
    tile("held or blocked", counts.held, NIGHT.amber, split("held")),
    tile("failed", counts.failed, NIGHT.red, split("failed")),
    tile("skipped", counts.skipped, NIGHT.indigo, split("skipped")),
    tile("checks", facts.checks, NIGHT.text),
    tile("restarts", facts.restarts, facts.restarts > 0 ? NIGHT.red : NIGHT.text),
    tile("active hours", facts.activeHours.toFixed(1), NIGHT.moon),
    tile("main gate", facts.mainGate, gateColor)
  ].join("\n");

  const rows = facts.rows.map((row) => {
    const links = changeLinks(row).map(({ url, text }) => link(url, text, `color:${NIGHT.indigo}`)).join(" · ") || "—";
    const details = [
      row.reason,
      row.fixRounds > 0 ? plural(row.fixRounds, "fix round") : null,
      row.rulesFixed.length > 0 ? `fixed ${row.rulesFixed.join(", ")}` : null,
      row.sessions.length > 0 ? `Tirion ${row.sessions.join(", ")}` : null
    ].filter(Boolean).join(" · ") || "—";
    return `<tr><td>${escapeXml(row.name)}${row.kind === "job" ? ' <span class="dim">(janitor)</span>' : ""}</td>` +
      `<td><span class="pill" style="background:${outcomeColor(row.outcome)}">${escapeXml(row.label)}</span></td>` +
      `<td>${links}</td><td>${escapeXml(details)}</td></tr>`;
  }).join("\n");

  const list = (items, empty) => (items.length === 0
    ? `<p>${escapeXml(empty)}</p>`
    : `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Night shift ${escapeXml(facts.shiftId)}</title>
<style>
  body { margin: 0; background: ${NIGHT.navy}; color: ${NIGHT.text}; font: 15px/1.5 "Segoe UI", Arial, sans-serif; }
  main { max-width: 1320px; margin: 0 auto; padding: 32px 24px; }
  h1 { color: ${NIGHT.moon}; margin: 0; }
  h2 { color: ${NIGHT.moon}; font-size: 18px; margin: 32px 0 12px; }
  .dim, .note, .when { color: ${NIGHT.dim}; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-top: 24px; }
  .tile { background: ${NIGHT.panel}; border-radius: 10px; padding: 14px 16px; }
  .value { font-size: 30px; font-weight: 700; }
  .note { font-size: 12px; }
  table { width: 100%; border-collapse: collapse; background: ${NIGHT.panel}; border-radius: 10px; }
  th, td { text-align: left; vertical-align: top; padding: 9px 12px; border-bottom: 1px solid ${NIGHT.navy}; overflow-wrap: anywhere; }
  .pill { display: inline-block; padding: 1px 10px; border-radius: 999px; color: ${NIGHT.navy}; font-weight: 700; white-space: nowrap; }
  .lane { display: grid; grid-template-columns: 240px 1fr 330px; gap: 12px; align-items: center; margin: 6px 0; font-size: 13px; }
  .who { overflow-wrap: anywhere; }
  .track { position: relative; height: 14px; background: ${NIGHT.panel}; border-radius: 7px; overflow: hidden; }
  .bar { position: absolute; top: 0; bottom: 0; }
</style>
</head>
<body>
<main>
<h1>&#9790; Night shift ${escapeXml(facts.shiftId)}</h1>
<p class="dim">${escapeXml(facts.startTime)} to ${escapeXml(facts.endTime)}${facts.finished ? "" : ", still running"}. ${link(facts.reportUrl, "Full morning report", `color:${NIGHT.indigo}`)}</p>
<div class="tiles">
${tiles}
</div>
<h2>Every flag and job</h2>
${facts.rows.length === 0 ? "<p>No flag or job was recorded.</p>" : `<table>\n<tr><th>Name</th><th>Outcome</th><th>Links</th><th>Details</th></tr>\n${rows}\n</table>`}
<h2>What went wrong</h2>
${list(facts.wentWrong.map(escapeXml), NOTHING_WRONG)}
<h2>Needs you</h2>
${list(facts.needsYou.map((item) => escapeXml(item.text) + (item.prUrl ? ` ${link(item.prUrl, `PR #${item.prNumber}`, `color:${NIGHT.indigo}`)}` : "")), NOTHING_NEEDED)}
<h2>Timeline</h2>
<p class="dim">${escapeXml(facts.startTime)} to ${escapeXml(facts.endTime)}; faint: queued, solid: being worked on.</p>
${facts.rows.length === 0 ? "<p>Nothing was queued.</p>" : timeline(facts)}
</main>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------------------------------------------
// Voice note

/** A flag or job name as it is said aloud: `fuzzy_search` is "the fuzzy search flag". */
function spokenName(row) {
  if (row.kind === "job") return `the ${row.name.replace(/^sonar-/, "").replace(/[_-]+/g, " ")} cleanup`;
  return `the ${row.name.replace(/[_-]+/g, " ")} flag`;
}

function times(count) {
  return count === 1 ? "once" : `${count} times`;
}

/** The main thing that went wrong, as one sentence; null when nothing did. */
function mainTrouble(facts) {
  const { problems, rows } = facts;
  const stuck = [...rows.filter((row) => row.outcome === "failed"), ...rows.filter((row) => row.outcome === "blocked")];
  if (stuck.length > 0) {
    const [first] = stuck;
    const verb = first.outcome === "failed" ? "failed on" : "held back";
    const more = stuck.length > 1 ? ` ${plural(stuck.length - 1, "other change")} got stuck too.` : "";
    return `We ${verb} ${spokenName(first)}, because ${first.cause}.${more}`;
  }
  if (problems.restarts > 0) return `We had to restart ${times(problems.restarts)}.`;
  if (problems.pauses > 0) return `We were paused ${times(problems.pauses)}, with no checks running.`;
  if (problems.sonarRejections > 0) return `SonarQube turned our work down ${times(problems.sonarRejections)} before it was right.`;
  if (problems.tirionIncomplete > 0) return `Tirion's sessions ended early ${times(problems.tirionIncomplete)}, though the checks passed what they wrote.`;
  return facts.wentWrong.length > 0 ? "Not everything went smoothly, and the written report says what." : null;
}

/** At most 70 words for the crew to read out: what got done, what went wrong and what needs a human. */
export function voiceNoteScript(facts) {
  const { problems, flagCounts, jobCounts } = facts;
  const done = [];
  if (flagCounts.merged > 0) done.push(`retired ${plural(flagCounts.merged, "flag")}`);
  if (jobCounts.merged > 0) done.push(`finished ${plural(jobCounts.merged, "cleanup job")}`);
  const trouble = mainTrouble(facts);
  const pending = facts.needsYou.filter((item) => item.pending).length;
  const gate = facts.needsYou.some((item) => item.gate);
  const stuck = facts.needsYou.filter((item) => !item.pending && !item.gate).length;
  const asks = [
    gate ? "fix the failing SonarQube gate on main" : null,
    stuck > 0 ? `look at ${plural(stuck, "stuck change")}` : null,
    pending > 0 ? `approve ${plural(pending, "waiting flag")}` : null
  ].filter(Boolean);
  const sentences = [
    `${facts.greeting.split(".")[0]}.`,
    done.length > 0 ? `We ${done.join(" and ")}.` : "We merged nothing this time.",
    trouble ?? "Nothing went wrong.",
    asks.length > 0 ? `We need you to ${asks.join(" and ")}.` : "We need nothing from you."
  ];
  // Extra honesty, only while it fits.
  const extras = [
    problems.restarts > 0 && !trouble?.includes("restart") ? `We also restarted ${times(problems.restarts)}.` : null,
    problems.fixRounds > 0 ? `Tirion needed ${plural(problems.fixRounds, "fix round")}.` : null,
    problems.tirionIncomplete > 0 && !trouble?.includes("incomplete")
      ? `Tirion's sessions ended early ${times(problems.tirionIncomplete)}, though the checks passed what they wrote.` : null
  ].filter(Boolean);
  const words = (list) => list.join(" ").split(/\s+/).length;
  for (const extra of extras) {
    const longer = [...sentences.slice(0, -1), extra, sentences.at(-1)];
    if (words(longer) <= VOICE_WORD_LIMIT) sentences.splice(-1, 0, extra);
  }
  return sentences.join(" ").split(/\s+/).slice(0, VOICE_WORD_LIMIT).join(" ");
}

// ---------------------------------------------------------------------------------------------------------------
// Comic strip

/** `text` in at most `lines` lines of about `width` characters, the last one ending in an ellipsis if cut. */
function wrap(text, width, lines) {
  const words = String(text).split(/\s+/).filter(Boolean)
    .flatMap((word) => word.match(new RegExp(`.{1,${width}}`, "gu")) ?? []);
  const out = [];
  for (const word of words) {
    if (out.length > 0 && out.at(-1).length + 1 + word.length <= width) out[out.length - 1] += ` ${word}`;
    else out.push(word);
  }
  if (out.length <= lines) return out;
  const kept = out.slice(0, lines);
  kept[lines - 1] = `${kept[lines - 1].slice(0, width - 1)}…`;
  return kept;
}

function svgText(x, y, lines, { size, fill, weight = 400, anchor = "start" }) {
  const spans = lines.map((line, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : Math.round(size * 1.35)}">${escapeXml(line)}</tspan>`).join("");
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}">${spans}</text>`;
}

function names(rows, limit = 3) {
  const shown = rows.slice(0, limit).map((row) => row.name).join(", ");
  return rows.length > limit ? `${shown} and ${rows.length - limit} more` : shown;
}

function scoutLine(facts) {
  const flags = facts.rows.filter((row) => row.kind === "flag" && row.queuedAt && row.reason !== ALREADY_REMOVED);
  const jobs = facts.rows.filter((row) => row.kind === "job");
  const found = flags.length > 0 ? `${plural(flags.length, "flag")} due: ${names(flags)}.` : "No flag was due.";
  return jobs.length > 0 ? `${found} Also ${plural(jobs.length, "SonarQube cleanup job")}.` : found;
}

function tirionLine(facts) {
  const changes = facts.rows.filter((row) => row.prNumber !== null).length;
  const wrote = changes > 0 ? `I opened ${plural(changes, "pull request")}.` : "I opened no pull request.";
  const incomplete = facts.problems.tirionIncomplete;
  return incomplete > 0 ? `${wrote} Honestly: my session ended early ${times(incomplete)}, but every change still had to pass the checks.` : wrote;
}

function verdictLine(facts) {
  const stuck = facts.rows.filter(isStuck);
  if (stuck.length > 0) {
    const [first] = stuck;
    const more = stuck.length > 1 ? ` (+${stuck.length - 1} more stuck)` : "";
    return `Not this one: ${first.name} ${first.label === "failed" ? "failed" : `is ${first.label}`}${more}. ${noStop(first.reason)}.`;
  }
  const sentBack = facts.rows.filter((row) => row.sentBack);
  if (sentBack.length > 0) return `No! I sent ${names(sentBack)} back. Tirion fixed it, and then it passed.`;
  if (facts.problems.sonarRejections > 0) return "No at first. The gate only passed after another try.";
  const merged = facts.counts.merged;
  return merged > 0 ? `The gate passes. ${plural(merged, "change")} merged.` : "I had nothing to judge.";
}

function morningLine(facts) {
  const { counts } = facts;
  const numbers = `${counts.merged} merged, ${counts.held} held or blocked, ${counts.failed} failed, ${counts.skipped} skipped.`;
  if (facts.needsYou.length === 0) return `${numbers} Nothing needs you.`;
  const stuck = facts.needsYou.filter((item) => !item.pending && !item.gate);
  const pending = facts.needsYou.filter((item) => item.pending);
  const asks = [
    facts.needsYou.some((item) => item.gate) ? "fix the red main gate" : null,
    stuck.length > 0 ? `look at ${names(stuck)}` : null,
    pending.length > 0 ? `approve ${names(pending)}` : null
  ].filter(Boolean);
  return `${numbers} Needs you: ${asks.join("; ")}.`;
}

function wentWrongStrip(facts) {
  const { problems } = facts;
  const parts = [
    [problems.held, "held or blocked change"],
    [problems.failed, "failed change"],
    [problems.restarts, "restart"],
    [problems.pauses, "pause"],
    [problems.sonarRejections, "SonarQube rejection"],
    [problems.fixRounds, "Tirion fix round"],
    [problems.tirionIncomplete, "early-ended Tirion session"],
    [problems.checkErrors, "failed check"]
  ].filter(([count]) => count > 0).map(([count, what]) => plural(count, what));
  if (parts.length > 0) return `What went wrong: ${parts.join(", ")}.`;
  return facts.wentWrong.length > 0 ? `What went wrong: ${facts.wentWrong[0]}` : NOTHING_WRONG;
}

const COMIC_ART = {
  // A crescent moon, stars and the Scout with a magnifying glass.
  night: (sky) => `<circle cx="90" cy="140" r="42" fill="${NIGHT.moon}"/><circle cx="110" cy="126" r="38" fill="${sky}"/>
<circle cx="200" cy="110" r="3" fill="${NIGHT.text}"/><circle cx="230" cy="170" r="2" fill="${NIGHT.text}"/><circle cx="160" cy="190" r="2" fill="${NIGHT.text}"/>
<circle cx="110" cy="270" r="36" fill="${NIGHT.indigo}"/><rect x="76" y="308" width="68" height="70" rx="20" fill="${NIGHT.indigo}"/>
<circle cx="98" cy="264" r="5" fill="${NIGHT.navy}"/><circle cx="124" cy="264" r="5" fill="${NIGHT.navy}"/>
<circle cx="195" cy="300" r="28" fill="none" stroke="${NIGHT.moon}" stroke-width="8"/><line x1="175" y1="320" x2="145" y2="350" stroke="${NIGHT.moon}" stroke-width="10"/>`,
  // Tirion: a robot head made of rounded rectangles.
  robot: () => `<line x1="130" y1="175" x2="130" y2="210" stroke="${NIGHT.dim}" stroke-width="6"/><circle cx="130" cy="170" r="11" fill="${NIGHT.red}"/>
<rect x="55" y="210" width="150" height="130" rx="28" fill="${NIGHT.dim}"/><rect x="76" y="238" width="40" height="32" rx="10" fill="${NIGHT.navy}"/>
<rect x="144" y="238" width="40" height="32" rx="10" fill="${NIGHT.navy}"/><rect x="92" y="298" width="76" height="14" rx="7" fill="${NIGHT.navy}"/>
<rect x="38" y="248" width="17" height="50" rx="8" fill="${NIGHT.indigo}"/><rect x="205" y="248" width="17" height="50" rx="8" fill="${NIGHT.indigo}"/>`,
  // SonarQube: a shield, coloured by the verdict.
  shield: (sky, color) => `<path d="M130 170 L215 200 L205 300 Q190 350 130 375 Q70 350 55 300 L45 200 Z" fill="${color}"/>
<circle cx="104" cy="245" r="9" fill="${NIGHT.navy}"/><circle cx="156" cy="245" r="9" fill="${NIGHT.navy}"/><rect x="100" y="295" width="60" height="10" rx="5" fill="${NIGHT.navy}"/>`,
  // Morning: the sun over the horizon.
  morning: () => `<circle cx="130" cy="300" r="70" fill="${NIGHT.moon}"/><rect x="30" y="300" width="200" height="80" fill="${NIGHT.indigo}"/>
<line x1="130" y1="200" x2="130" y2="175" stroke="${NIGHT.moon}" stroke-width="8"/><line x1="60" y1="230" x2="42" y2="212" stroke="${NIGHT.moon}" stroke-width="8"/><line x1="200" y1="230" x2="218" y2="212" stroke="${NIGHT.moon}" stroke-width="8"/>`
};

function panel({ x, y, sky, caption, speech, art }) {
  return `<g transform="translate(${x} ${y})">
<rect width="770" height="400" rx="16" fill="${sky}" stroke="${NIGHT.indigo}" stroke-width="4"/>
<rect x="16" y="16" width="738" height="52" rx="8" fill="${NIGHT.moon}"/>
${svgText(32, 51, wrap(caption, 56, 1), { size: 26, weight: 700, fill: NIGHT.navy })}
${art}
<path d="M272 250 L232 285 L272 295 Z" fill="#ffffff"/>
<rect x="270" y="92" width="480" height="286" rx="24" fill="#ffffff"/>
${svgText(292, 134, wrap(speech, 34, 7), { size: 25, fill: NIGHT.navy })}
</g>`;
}

/** A four-panel recap of the night as one 1600 by 900 SVG. */
export function renderComicSvg(facts) {
  const sky = NIGHT.panel;
  const stuck = facts.rows.some(isStuck);
  const rejected = facts.problems.sonarRejections > 0;
  let verdictColor = NIGHT.mint;
  if (stuck) verdictColor = NIGHT.amber;
  else if (rejected) verdictColor = NIGHT.red;
  const panels = [
    panel({ x: 20, y: 20, sky, caption: `1. Night falls (${facts.startTime}): the Scout looks around`, speech: scoutLine(facts), art: COMIC_ART.night(sky) }),
    panel({ x: 810, y: 20, sky, caption: "2. Tirion writes the changes", speech: tirionLine(facts), art: COMIC_ART.robot() }),
    panel({ x: 20, y: 440, sky, caption: "3. SonarQube's verdict", speech: verdictLine(facts), art: COMIC_ART.shield(sky, verdictColor) }),
    panel({ x: 810, y: 440, sky: "#2a2f6b", caption: `4. Morning (${facts.endTime}): the numbers`, speech: morningLine(facts), art: COMIC_ART.morning() })
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900" font-family="Segoe UI, Arial, sans-serif">
<rect width="1600" height="900" fill="${NIGHT.navy}"/>
${panels.join("\n")}
${svgText(800, 877, wrap(wentWrongStrip(facts), 135, 1), { size: 22, weight: 600, fill: NIGHT.moon, anchor: "middle" })}
</svg>
`;
}

// ---------------------------------------------------------------------------------------------------------------
// Writing the pack

const RENDERERS = { renderEmailDigest, renderDashboard, voiceNoteScript, renderComicSvg };

/**
 * Writes every format to `<shiftDir>/report/` from `shift.json` and `discord-approvals.json` (the logs only
 * supply the time a restarted process stopped, as in the morning report). `synthesise(text, path)`, when given,
 * makes `voice-note.mp3` and answers `{ ok, reason }`. One format failing never stops the others. Returns
 * `{ files: { name: path }, errors: [{ format, message }] }`. `renderers` replaces renderers in tests.
 */
export async function writeReportPack(shiftDir, { now = Date.now(), synthesise, renderers } = {}) {
  const { renderEmailDigest: digest, renderDashboard: dashboard, voiceNoteScript: script, renderComicSvg: comic } =
    { ...RENDERERS, ...renderers };
  const files = {};
  const errors = [];
  const fail = (format, error) => errors.push({ format, message: error?.message ?? String(error) });
  const directory = join(shiftDir, "report");
  let facts;
  try {
    const saved = JSON.parse(await readFile(join(shiftDir, "shift.json"), "utf8"));
    const state = await withStopTimes(saved, shiftDir);
    facts = reportFacts(state, { discordApprovals: await readDiscordApprovals(shiftDir), now });
    await mkdir(directory, { recursive: true });
  } catch (error) {
    fail("facts", error);
    return { files, errors };
  }
  const write = async (name, content) => {
    const path = join(directory, name);
    await writeFile(path, content);
    files[name] = path;
  };
  const format = async (name, produce) => {
    try {
      await produce();
    } catch (error) {
      fail(name, error);
    }
  };

  await format("digest", async () => {
    const { html, text, eml } = digest(facts);
    await write("digest.html", html);
    await write("digest.txt", text);
    await write("digest.eml", eml);
  });
  await format("dashboard", () => write("dashboard.html", dashboard(facts)));
  let spoken = null;
  await format("voice-note", async () => {
    spoken = script(facts);
    await write("voice-note.txt", `${spoken}\n`);
  });
  await format("comic", () => write("comic.svg", comic(facts)));
  if (synthesise && spoken) {
    await format("voice-note.mp3", async () => {
      const path = join(directory, "voice-note.mp3");
      // An mp3 from an earlier run would no longer match the script.
      await rm(path, { force: true });
      const result = await synthesise(spoken, path);
      if (!result?.ok) throw new Error(result?.reason ?? "no reason given");
      files["voice-note.mp3"] = path;
    });
  }
  return { files, errors };
}
