// `npm run timeline -- --shift <id>`: the shift at a glance, as one self-contained HTML page.
// Reads runs/<id>/shift.json and runs/<id>/shift-log.jsonl and writes runs/<id>/timeline.html: a header with
// the shift's duration, checks, restarts, merged/blocked counts and the main gate, then one lane per flag with
// its steps (Scout, Tirion, Checks, SonarQube, Gatekeeper, Merge, Reviewer) as blocks placed by time (green
// done, amber held, red failed; GitHub Actions results show as Checks blocks), restarts as vertical lines, and
// links to the pull request and the commit on GitHub, to the SonarQube dashboard and to the branch's GitHub Actions run. Inline CSS only: no scripts, fonts or other external assets. Every text from the logs
// is escaped.
// `--runs-dir <folder>` reads another runs folder, for example the one `npm run plug-test -- --keep` leaves.
import { readFile, rename, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { COMMIT_URL, prOf } from "../src/morning-report.mjs";
import { DEFAULT_GITHUB_REPOSITORY, parseRepository } from "../src/github-checks.mjs";
import { resolveRunDirectory } from "../src/run-directory.mjs";

/** The steps of a flag lane, in workflow order. */
export const STAGES = ["Scout", "Tirion", "Checks", "SonarQube", "Gatekeeper", "Merge", "Reviewer"];
const ROLE_STAGES = {
  Scout: "Scout", Tirion: "Tirion", Checks: "Checks", SonarQube: "SonarQube",
  Gatekeeper: "Gatekeeper", Merger: "Merge", Reviewer: "Reviewer"
};
const STEP_STAGES = {
  scan: "Scout", scout: "Scout", build: "Tirion", publish: "SonarQube",
  gatekeeper: "Gatekeeper", merge: "Merge", reviewer: "Reviewer"
};
// Steps whose finished line sums up several lines already logged by Tirion, Checks and SonarQube.
const SUMMARY_STEPS = new Set(["build", "publish"]);
const SEVERITY = { done: 0, held: 1, failed: 2 };
const MAX_MESSAGES_PER_BLOCK = 8;
// The Supervisor's lines that begin an attempt: "starting `flag` (keep on)" and "SonarQube janitor starting `job`: ...".
const STARTING_LINE = /^(?:SonarQube janitor )?starting `/;

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[char]);
}

/** Escaped text for an attribute, keeping line breaks (for tooltips). */
function attribute(value) {
  return escapeHtml(value).replace(/\r?\n/g, "&#10;");
}

/** Only http(s) links from the logs are linked. */
function safeUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** The shift's own `owner/name` when it is a valid GitHub repository name, otherwise the default. */
function repositoryOf(state) {
  const value = state.githubRepository;
  if (typeof value !== "string") return DEFAULT_GITHUB_REPOSITORY;
  try {
    const { owner, repo } = parseRepository(value);
    return value === `${owner}/${repo}` ? value : DEFAULT_GITHUB_REPOSITORY;
  } catch {
    return DEFAULT_GITHUB_REPOSITORY;
  }
}

function commitUrl(sha, repository = DEFAULT_GITHUB_REPOSITORY) {
  if (typeof sha !== "string" || !/^[0-9a-f]{7,64}$/i.test(sha)) return null;
  return repository === DEFAULT_GITHUB_REPOSITORY ? `${COMMIT_URL}${sha}` : `https://github.com/${repository}/commit/${sha}`;
}

function time(value) {
  const ms = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function pad(value) {
  return String(value).padStart(2, "0");
}

/** Local clock time (the page is read by people in their own time zone). */
function clock(ms, seconds = true) {
  const date = new Date(ms);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}${seconds ? `:${pad(date.getSeconds())}` : ""}`;
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes} min${total % 60 ? ` ${total % 60} s` : ""}`;
  return `${Math.floor(minutes / 60)} h ${pad(minutes % 60)} min`;
}

function oneLine(text, limit = 300) {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

function worse(a, b) {
  return SEVERITY[b] > SEVERITY[a] ? b : a;
}

function gateClass(status) {
  if (status === "passed") return "done";
  if (status === "failed") return "failed";
  return "held";
}

export function parseJsonLines(text) {
  const entries = [];
  for (const line of String(text ?? "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (entry && typeof entry === "object") entries.push(entry);
    } catch {
      // A line cut off by a kill.
    }
  }
  return entries;
}

/** Which lane step a flag's log line belongs to, or null for Supervisor lines that only pass the time. */
function stageFor(entry) {
  if (entry.role === "Supervisor") {
    if (entry.error && entry.step) return STEP_STAGES[entry.step] ?? "Supervisor";
    return null;
  }
  return ROLE_STAGES[entry.role] ?? null;
}

function statusFor(stage, entry) {
  const message = String(entry.message ?? "");
  if (entry.error) return "failed";
  switch (stage) {
    case "Tirion":
      if (typeof entry.tirionStatus === "string" && entry.tirionStatus !== "succeeded") return "failed";
      return message.startsWith("could not produce") ? "failed" : "done";
    case "Checks":
      if (entry.ok === false) return "failed";
      // A GitHub Actions result that is neither passed nor failed (timed out, still pending).
      if (typeof entry.ci === "string" && entry.ci !== "passed") return "held";
      return "done";
    case "SonarQube":
      if (entry.timedOut || entry.ciFailed) return "held";
      if (typeof entry.gate === "string") {
        if (entry.gate === "failed") return "failed";
        if (entry.gate !== "passed") return "held";
        return (entry.issues ?? 0) > 0 ? "failed" : "done";
      }
      if (message.startsWith("nothing published") || message.startsWith("no analysis")) return "held";
      return "done";
    case "Merge":
      if (message.startsWith("held")) return "held";
      if (message.startsWith("merge of")) return "failed";
      return "done";
    default:
      return "done";
  }
}

/**
 * Turns one flag's log lines into blocks. Blocks follow each other: each starts where the previous one ended
 * (or at a restart) and ends at its own log line, so time spent in Supervisor work is shown in the next step.
 * The exception is a retry: after the Supervisor's "`name` is <state>" line (the one carrying `outcome`) ends an
 * attempt, the next "starting `name`" line begins a new attempt, and its first block starts there, so the wait
 * between the attempts is left empty.
 */
export function laneBlocks(entries, { startedAt, restarts = [] } = {}) {
  const blocks = [];
  const restartTimes = restarts.map(time).filter((ms) => ms !== null).sort((a, b) => a - b);
  let cursor = time(startedAt);
  let segment = 0;
  let nextRestart = 0;
  let attemptEnded = false;
  for (const entry of entries) {
    const at = time(entry.at);
    if (at === null) continue;
    while (nextRestart < restartTimes.length && restartTimes[nextRestart] <= at) {
      const restartAt = restartTimes[nextRestart];
      if (cursor !== null && restartAt > cursor) {
        cursor = restartAt;
        segment += 1;
      }
      nextRestart += 1;
    }
    cursor ??= at;
    if (entry.role === "Supervisor" && !entry.error) {
      if (typeof entry.outcome === "string") {
        attemptEnded = true;
      } else if (attemptEnded && STARTING_LINE.test(String(entry.message ?? ""))) {
        attemptEnded = false;
        cursor = Math.max(cursor, at);
        segment += 1;
      }
    }
    const stage = stageFor(entry);
    if (!stage) continue;
    const status = statusFor(stage, entry);
    const message = `${clock(at)} ${entry.role ?? "?"}: ${oneLine(entry.message)}`;
    const last = blocks.at(-1);
    const sameSegment = last && last.segment === segment;

    // A build or publish step's closing line sums up lines already shown: it extends the last block.
    if (entry.step && SUMMARY_STEPS.has(entry.step) && !entry.error && sameSegment &&
      blocks.some((block) => block.segment === segment && block.stage === stage)) {
      last.end = Math.max(last.end, at);
      if (last.messages.length < MAX_MESSAGES_PER_BLOCK) last.messages.push(message);
      cursor = at;
      continue;
    }
    if (sameSegment && last.stage === stage) {
      last.end = Math.max(last.end, at);
      last.status = worse(last.status, status);
      if (last.messages.length < MAX_MESSAGES_PER_BLOCK) last.messages.push(message);
      cursor = at;
      continue;
    }
    const start = Math.min(cursor, at);
    let end = at;
    // Tirion's line comes after its local checks: its own duration ends the Tirion block, Checks takes the rest.
    if (stage === "Tirion" && !entry.step && Number.isFinite(entry.durationMs)) {
      end = Math.min(at, start + Math.max(0, entry.durationMs));
    }
    blocks.push({ stage, status, start, end, segment, messages: [message] });
    cursor = end;
  }
  return blocks;
}

function flagEntries(state) {
  return Object.entries(state.flags ?? {}).map(([name, entry]) => ({ name, ...(entry ?? {}) }));
}

function jobEntries(state) {
  const jobs = state.jobs && typeof state.jobs === "object" ? state.jobs : {};
  return Object.entries(jobs).map(([name, entry]) => ({ name, ...(entry ?? {}) }));
}

/** `2 issues in app/components/error.js`, `1 issue in …`; null when the job lists no issues. */
function jobSummary(job) {
  if (!Array.isArray(job.issues)) return null;
  const count = `${job.issues.length} ${job.issues.length === 1 ? "issue" : "issues"}`;
  return typeof job.file === "string" && job.file ? `${count} in ${job.file}` : count;
}

/** The timeline page as HTML, from shift.json (`state`) and the shift log lines (`log`). */
export function renderTimeline(state, log = []) {
  const shiftId = state.shiftId ?? "?";
  const flags = flagEntries(state);
  const jobs = jobEntries(state);
  const repository = repositoryOf(state);
  const restarts = (state.restarts ?? []).filter((restart) => time(restart?.at) !== null);
  const checks = (state.checks ?? []).filter((check) => time(check?.at) !== null);
  const count = (name) => [...flags, ...jobs].filter((entry) => entry.state === name).length;
  const logTimes = log.map((entry) => time(entry.at)).filter((ms) => ms !== null);

  const laneFor = (kind) => (flag) => {
    const entries = log.filter((entry) => entry[kind] === flag.name);
    return {
      kind, flag, entries,
      blocks: laneBlocks(entries, { startedAt: flag.startedAt, restarts: restarts.map((restart) => restart.at) })
    };
  };
  const started = (kind) => (flag) => flag.state !== "skipped" &&
    (flag.startedAt || log.some((entry) => entry[kind] === flag.name && stageFor(entry)));
  const lanes = [
    ...flags.filter(started("flag")).map(laneFor("flag")),
    ...jobs.filter(started("job")).map(laneFor("job"))
  ].sort((a, b) => (time(a.flag.startedAt) ?? a.blocks[0]?.start ?? Infinity) - (time(b.flag.startedAt) ?? b.blocks[0]?.start ?? Infinity));

  const t0 = time(state.startedAt) ?? (logTimes.length > 0 ? Math.min(...logTimes) : 0);
  const endCandidates = [time(state.finishedAt) ?? time(state.updatedAt), ...logTimes, ...lanes.flatMap((lane) => lane.blocks.map((block) => block.end))]
    .filter((ms) => ms !== null);
  const t1 = Math.max(t0 + 1000, ...endCandidates);
  const span = t1 - t0;
  const pct = (ms) => Math.min(100, Math.max(0, ((ms - t0) / span) * 100)).toFixed(3);
  const width = (start, end) => Math.max(0, ((end - start) / span) * 100).toFixed(3);
  const showSeconds = span < 20 * 60_000;

  const mainGate = state.mainGate?.status ?? "unknown";
  const mainGateUrl = safeUrl(state.mainGate?.url);
  const shiftEnd = time(state.finishedAt);
  const duration = `${formatDuration((shiftEnd ?? t1) - t0)} (${clock(t0, false)} to ${clock(shiftEnd ?? t1, false)}${shiftEnd ? "" : ", still running"})`;

  const link = (url, text) => (url ? `<a href="${attribute(url)}">${escapeHtml(text)}</a>` : "");
  const restartLines = restarts.map((restart, index) => {
    const at = time(restart.at);
    const what = restart.resumedFlag
      ? `${restart.resumedFlag} resumed ${restart.resumedStep ? `after step ${restart.resumedStep}` : "from its first step"}`
      : "no flag was in progress";
    return `<div class="restart" style="left:${pct(at)}%" title="${attribute(`Restart ${index + 1} at ${clock(at)}: ${what}`)}"></div>`;
  }).join("");

  const out = [];
  out.push("<!doctype html>", "<html lang=\"en\">", "<head>", "<meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    `<title>Shift ${escapeHtml(shiftId)} timeline</title>`, `<style>${CSS}</style>`, "</head>", "<body>");

  out.push("<header>", `<h1>Shift <code>${escapeHtml(shiftId)}</code> timeline</h1>`, "<dl class=\"facts\">");
  const fact = (term, value) => out.push(`<div><dt>${escapeHtml(term)}</dt><dd>${value}</dd></div>`);
  fact("Duration", escapeHtml(duration));
  fact("Checks", escapeHtml(checks.length));
  fact("Restarts", escapeHtml(restarts.length));
  fact("Merged", `<span class="count done-text">${count("merged")}</span>`);
  fact("Blocked", `<span class="count held-text">${count("blocked")}</span>`);
  if (count("failed") > 0) fact("Failed", `<span class="count failed-text">${count("failed")}</span>`);
  fact("Main gate", `<span class="badge ${gateClass(mainGate)}">${escapeHtml(mainGate)}</span>` +
    (mainGateUrl ? ` ${link(mainGateUrl, "SonarQube dashboard")}` : ""));
  out.push("</dl>");
  out.push("<p class=\"legend\"><span class=\"swatch done\"></span>done <span class=\"swatch held\"></span>held " +
    "<span class=\"swatch failed\"></span>failed <span class=\"swatch restart-swatch\"></span>restart · steps: " +
    `${STAGES.map(escapeHtml).join(" → ")} · hover a block for its log lines</p>`);
  out.push("</header>", "<main>");

  // Time axis.
  const ticks = [];
  for (let index = 0; index <= 6; index += 1) {
    const at = t0 + (span * index) / 6;
    const align = index === 0 ? "first" : index === 6 ? "last" : "";
    ticks.push(`<span class="tick ${align}" style="left:${pct(at)}%">${escapeHtml(clock(at, showSeconds))}</span>`);
  }
  out.push(`<div class="row axis"><div class="label"></div><div class="track">${ticks.join("")}${restarts.map((restart, index) =>
    `<span class="restart-label" style="left:${pct(time(restart.at))}%">restart ${index + 1}</span>`).join("")}</div></div>`);

  // Maintenance checks.
  const checkMarks = checks.map((check) => {
    const at = time(check.at);
    const status = check.error ? "failed" : gateClass(check.mainGate);
    const details = check.error
      ? `failed: ${oneLine(check.error)}`
      : `main gate ${check.mainGate ?? "unknown"}${check.queued?.length ? `; queued ${check.queued.join(", ")}` : ""}`;
    return `<div class="check ${status}" style="left:${pct(at)}%" title="${attribute(`Check ${check.number ?? "?"} at ${clock(at)}: ${details}`)}"></div>`;
  }).join("");
  out.push(`<div class="row"><div class="label"><strong>Maintenance checks</strong><span class="sub">${escapeHtml(checks.length)} · main gate each time</span></div>` +
    `<div class="track checks">${checkMarks}${restartLines}</div></div>`);

  if (lanes.length === 0) out.push("<p class=\"empty\">No flag was worked on during this shift.</p>");
  for (const { kind, flag, entries, blocks } of lanes) {
    const result = flag.result ?? {};
    const sha = result.merge?.status === "merged" ? result.merge.sha : null;
    const sonarUrl = safeUrl(result.publish?.gate?.url) ?? mainGateUrl;
    const ciUrl = safeUrl(result.publish?.ci?.url);
    const pr = prOf(flag);
    const prUrl = safeUrl(pr?.url);
    const started = time(flag.startedAt);
    const finished = time(flag.finishedAt);
    const outcome = flag.state ?? "unknown";
    const outcomeClass = outcome === "merged" ? "done" : outcome === "failed" ? "failed" : "held";
    const links = [
      prUrl ? link(prUrl, `PR #${pr.number}`) : "",
      sha && commitUrl(sha, repository) ? link(commitUrl(sha, repository), `commit ${sha.slice(0, 7)}`) : "",
      sonarUrl ? link(sonarUrl, "SonarQube") : "",
      ciUrl ? link(ciUrl, `GitHub Actions ${result.publish.ci.status ?? ""}`.trim()) : ""
    ].filter(Boolean).join(" · ");
    const branch = result.branch ?? result.publish?.branch ?? null;
    const sub = [
      kind === "job" ? jobSummary(flag) : typeof flag.keep === "boolean" ? `kept ${flag.keep ? "on" : "off"}` : null,
      started !== null && finished !== null ? formatDuration(finished - started) : null,
      branch
    ].filter(Boolean).map(escapeHtml).join(" · ");
    const blockHtml = blocks.map((block) => {
      const title = `${block.stage} (${block.status}) ${clock(block.start)} to ${clock(block.end)}, ${formatDuration(block.end - block.start)}\n` +
        block.messages.join("\n");
      return `<div class="block ${block.status}" style="left:${pct(block.start)}%;width:${width(block.start, block.end)}%" ` +
        `title="${attribute(title)}"><span>${escapeHtml(block.stage)}</span></div>`;
    }).join("");
    out.push(`<section class="row lane"><div class="label"><strong><code>${escapeHtml(flag.name)}</code></strong> ` +
      `<span class="badge ${outcomeClass}">${escapeHtml(outcome)}</span><span class="sub">${sub}</span>` +
      `${links ? `<span class="links">${links}</span>` : ""}</div>` +
      `<div class="track">${blockHtml}${restartLines}</div></section>`);
    if (entries.length > 0) {
      const lines = entries.map((entry) => {
        const at = time(entry.at);
        return `<li><time>${escapeHtml(at === null ? "--:--:--" : clock(at))}</time> <b>${escapeHtml(entry.role ?? "?")}</b> ${escapeHtml(oneLine(entry.message, 600))}</li>`;
      });
      out.push(`<details class="log"><summary>${escapeHtml(flag.name)}: ${entries.length} log lines</summary><ol>${lines.join("")}</ol></details>`);
    }
  }

  out.push("</main>", "<footer>");
  const skipped = flags.filter((flag) => flag.state === "skipped");
  if (skipped.length > 0) {
    out.push(`<p>Skipped, never touched: ${skipped.map((flag) =>
      `<code>${escapeHtml(flag.name)}</code> (${escapeHtml(flag.reason ?? "no reason recorded")})`).join(", ")}.</p>`);
  }
  const waiting = [...flags.map((flag) => ({ kind: "flag", flag })), ...jobs.map((flag) => ({ kind: "job", flag }))]
    .filter(({ kind, flag }) => flag.state === "queued" && !lanes.some((lane) => lane.kind === kind && lane.flag.name === flag.name))
    .map(({ flag }) => flag);
  if (waiting.length > 0) out.push(`<p>Queued, not started: ${waiting.map((flag) => `<code>${escapeHtml(flag.name)}</code>`).join(", ")}.</p>`);
  out.push(`<p>Built from <code>runs/${escapeHtml(shiftId)}/shift.json</code> and <code>shift-log.jsonl</code>. ` +
    "Times are local. Each block runs from the end of the previous one to its log line, except that a retry starts at its own starting line, so the wait between attempts is not drawn.</p>", "</footer>", "</body>", "</html>", "");
  return out.join("\n");
}

const CSS = `
:root{--done:#2f9e5b;--held:#e3a21a;--failed:#d64541;--restart:#5b4bdb;--ink:#1f2430;--muted:#6b7280;--line:#e5e7eb}
*{box-sizing:border-box}
body{margin:0;padding:24px 28px;font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:#f8f9fb}
h1{font-size:22px;margin:0 0 12px}
code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:.95em}
a{color:#2457c5}
.facts{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 10px}
.facts div{background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px 14px}
.facts dt{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.facts dd{margin:2px 0 0;font-size:16px;font-weight:600}
.count{font-size:18px}
.done-text{color:var(--done)}.held-text{color:#a86f00}.failed-text{color:var(--failed)}
.badge{display:inline-block;padding:1px 8px;border-radius:999px;color:#fff;font-size:12px;font-weight:600;vertical-align:middle}
.badge.done{background:var(--done)}.badge.held{background:var(--held)}.badge.failed{background:var(--failed)}
.legend{color:var(--muted);margin:0 0 18px}
.swatch{display:inline-block;width:12px;height:12px;border-radius:3px;margin:0 4px 0 8px;vertical-align:-1px}
.swatch.done{background:var(--done)}.swatch.held{background:var(--held)}.swatch.failed{background:var(--failed)}
.restart-swatch{width:3px;background:var(--restart)}
main{background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px 16px 14px}
.row{display:grid;grid-template-columns:280px 1fr;gap:14px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)}
.label{display:flex;flex-direction:column;gap:2px;min-width:0}
.label .badge{align-self:flex-start}
.label strong{overflow-wrap:anywhere}
.sub,.links{color:var(--muted);font-size:12px;overflow-wrap:anywhere}
.track{position:relative;height:34px;background:repeating-linear-gradient(90deg,#f3f4f6 0,#f3f4f6 1px,transparent 1px,transparent 16.666%);border-radius:6px}
.axis{border-bottom:2px solid var(--line)}
.axis .track{height:22px;background:none}
.tick{position:absolute;top:2px;transform:translateX(-50%);font-size:12px;color:var(--muted);white-space:nowrap}
.tick.first{transform:none}.tick.last{transform:translateX(-100%)}
.restart-label{position:absolute;top:-12px;transform:translateX(-50%);font-size:11px;color:var(--restart);font-weight:600;white-space:nowrap}
.block{position:absolute;top:4px;height:26px;min-width:4px;border-radius:4px;color:#fff;font-size:11px;font-weight:600;
  line-height:26px;padding:0 4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;border-right:1px solid #fff}
.block span{pointer-events:none}
.block.done{background:var(--done)}.block.held{background:var(--held);color:#3a2a00}.block.failed{background:var(--failed)}
.restart{position:absolute;top:-4px;bottom:-4px;width:0;border-left:3px dashed var(--restart);z-index:2}
.checks .check{position:absolute;top:11px;width:12px;height:12px;margin-left:-6px;border-radius:50%;border:2px solid #fff}
.check.done{background:var(--done)}.check.held{background:var(--held)}.check.failed{background:var(--failed)}
.log{margin:4px 0 8px 294px;color:var(--muted);font-size:12px}
.log ol{margin:6px 0;padding-left:18px}
.log time{font-family:ui-monospace,Consolas,monospace}
.empty{color:var(--muted)}
footer{color:var(--muted);font-size:12px;margin-top:14px}
@media (max-width:800px){.row{grid-template-columns:1fr}.log{margin-left:0}}
`.trim();

/** Reads shift.json and shift-log.jsonl in `shiftDir` and writes timeline.html next to them. */
export async function writeTimeline(shiftDir) {
  let state;
  try {
    state = JSON.parse(await readFile(join(shiftDir, "shift.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") throw new Error(`No shift.json in ${shiftDir}: has this shift run yet?`);
    throw new Error(`Could not read ${join(shiftDir, "shift.json")}: ${error.message}`);
  }
  let logText = "";
  try {
    logText = await readFile(join(shiftDir, "shift-log.jsonl"), "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const html = renderTimeline(state, parseJsonLines(logText));
  const path = join(shiftDir, "timeline.html");
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, html);
  await rename(temporary, path);
  return { path, html };
}

const usage = "Usage: npm run timeline -- --shift <id> [--runs-dir <folder>]";

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function main() {
  let values;
  try {
    ({ values } = parseArgs({ options: { shift: { type: "string" }, "runs-dir": { type: "string" } } }));
  } catch (error) {
    fail(`${error.message}\n${usage}`);
  }
  if (!values.shift) fail(usage);
  const runsRoot = values["runs-dir"]
    ? resolve(values["runs-dir"])
    : fileURLToPath(new URL("../runs", import.meta.url));
  const found = await stat(runsRoot).catch(() => null);
  if (!found?.isDirectory()) fail(`No runs folder at ${runsRoot}`);
  let shiftDir;
  try {
    shiftDir = await resolveRunDirectory(`runs/${values.shift}`, runsRoot);
  } catch (error) {
    fail(error.message);
  }
  try {
    const { path } = await writeTimeline(shiftDir);
    console.log(`Timeline: ${path}`);
  } catch (error) {
    fail(error.message);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await main();
