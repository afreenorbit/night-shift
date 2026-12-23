import { appendFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  AgentWorkflowRunner, defineWorkflow, inputStep, InMemoryOmegaDurableTaskJournalStore, OmegaRuntime,
  outputStep, tool, ToolRegistry, toolStep
} from "@future-agi/omega-core";
import { prNote } from "./crew-kit.mjs";
import { planFlags } from "./flag-plan.mjs";
import { FLAG_STEPS, runFlagWorkflow as defaultRunFlagWorkflow, shortSha } from "./flag-workflow.mjs";
import { COLORS, markdownForDiscord, sonarBranchUrl, sonarPullRequestUrl } from "./discord.mjs";
import { findRetirementCandidates } from "./discord-approvals.mjs";
import { planJanitorJobs, shiftTag } from "./janitor-plan.mjs";
import { runJanitorWorkflow as defaultRunJanitorWorkflow } from "./janitor-workflow.mjs";
import { CONFIG, testCommandText } from "./crew-config.mjs";
import {
  ALREADY_REMOVED, commitLink, commitUrl, crewSignOff, handoverCard, localTime, needsHumanReason, prLink, prOf, reportUrl, writeMorningReport
} from "./morning-report.mjs";
import { writeReportPack } from "./report-pack.mjs";
import { resolveRunDirectory } from "./run-directory.mjs";
import { compareCodeUnits } from "./compare.mjs";

export const ROLES = ["Supervisor", "Scout", "Tirion", "Checks", "SonarQube", "Gatekeeper", "Merger", "Reviewer"];
const finishedStates = new Set(["merged", "blocked", "failed", "skipped"]);
const reservedLogKeys = new Set(["at", "role", "message"]);
// Discord approval requests posted per check, and attempts at posting one before giving up on the flag.
const maxApprovalRequestsPerCheck = 2;
const maxApprovalPostAttempts = 3;
export { ALREADY_REMOVED };
const DETAIL_SECTIONS = new Set(["Flags", "What went wrong", "Needs a human"]);
const PACK_MESSAGE = "Also from tonight's crew: the comic, a voice note, the dashboard and the email digest";
const PACK_ATTACHMENTS = ["comic.png", "voice-note.mp3", "dashboard.html", "digest.html"];

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function iso(ms) {
  return new Date(ms).toISOString();
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function writeJsonAtomic(path, value) {
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, path);
}

/**
 * The shift log: every entry is appended to `shift-log.jsonl` (`{at, role, message, ...data}`, UTC) and
 * to `shift-log.md` as a local-time line, which `print` also receives. `listener`, when given, hears
 * `(role, message, data)` after the files are written.
 */
export function createShiftLog({ dir, now = Date.now, print, listener }) {
  const jsonlPath = join(dir, "shift-log.jsonl");
  const markdownPath = join(dir, "shift-log.md");
  return async function log(role, message, data = {}) {
    const at = iso(Number(now()));
    const extra = Object.fromEntries(Object.entries(data ?? {}).filter(([key]) => !reservedLogKeys.has(key)));
    await appendFile(jsonlPath, `${JSON.stringify({ at, role, message, ...extra })}\n`);
    const line = `\`${localTime(at)}\` **${role}** ${message}`;
    await appendFile(markdownPath, `${line}  \n`);
    print?.(line);
    await listener?.(role, message, extra);
  };
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

/** Takes `shift.lock` for this process. Refuses while the pid in it is alive; takes over from a dead one. */
async function acquireLock(dir) {
  const path = join(dir, "shift.lock");
  let previousPid = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await writeFile(path, `${process.pid}\n`, { flag: "wx", mode: 0o600 });
      return { path, previousPid };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    const text = await readFile(path, "utf8").catch(() => "");
    const pid = Number.parseInt(text.trim(), 10);
    if (Number.isInteger(pid) && pid > 0 && isProcessAlive(pid)) {
      throw new Error(`This shift is already running in process ${pid} (lock file ${path})`);
    }
    previousPid = Number.isInteger(pid) ? pid : null;
    await rm(path, { force: true });
  }
  throw new Error(`Could not take the shift lock ${path}`);
}

async function releaseLock(path) {
  const text = await readFile(path, "utf8").catch(() => "");
  if (Number.parseInt(text.trim(), 10) === process.pid) await rm(path, { force: true });
}

/** The last workflow step the flag finished, from its events.jsonl, or null. */
export async function lastFinishedStep(flagDir) {
  let text;
  try {
    text = await readFile(join(flagDir, "events.jsonl"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  let last = null;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue; // a line cut off by the kill
    }
    if (entry.event === "workflow.step.finished" && FLAG_STEPS.includes(entry.step)) last = entry.step;
  }
  return last;
}

/**
 * The maintenance check as a small Omega workflow: one tool step reads approvals.json from origin/main and
 * the main gate, and plans which flags are due.
 */
export async function runMaintenanceCheck({ deps, minutesSinceStart }) {
  const tools = new ToolRegistry();
  tools.register(tool({
    name: "maintenance_check",
    description: "Read flag approvals from origin/main and the SonarQube gate on main, and plan the due flags",
    inputSchema: {},
    annotations: { readOnly: true },
    execute: async ({ minutesSinceStart: minutes }) => {
      const started = Date.now();
      const approvals = await deps.readApprovals();
      const mainGate = await deps.readMainGate();
      const plan = planFlags(approvals, { minutesSinceStart: minutes });
      // Flags a product owner could still approve in Discord (unapproved, consistent, no overrides).
      const candidates = findRetirementCandidates(approvals);
      const approvedAfter = Object.fromEntries((approvals.flags ?? [])
        .filter((flag) => typeof flag?.name === "string")
        .map((flag) => [flag.name, typeof flag.approvedAfterMinutes === "number" ? flag.approvedAfterMinutes : null]));
      return JSON.parse(JSON.stringify({ plan, mainGate, approvedAfter, candidates, durationMs: Date.now() - started }));
    }
  }));
  const workflow = defineWorkflow({
    id: "night-shift-maintenance",
    name: "Night Shift maintenance check",
    steps: [
      inputStep(),
      toolStep("check", "maintenance_check", { arguments: { minutesSinceStart: "{{input.minutesSinceStart}}" } }),
      outputStep("final", { inputFrom: "nodes.check.content" })
    ]
  }).workflow;
  // The check only reads and is never resumed, so its journal lives in memory.
  const runner = new AgentWorkflowRunner({
    runtime: new OmegaRuntime({ tools }),
    journal: { store: new InMemoryOmegaDurableTaskJournalStore(), runId: `maintenance-${Date.now()}` }
  });
  const run = await runner.run(workflow, { input: { minutesSinceStart } });
  if (run.status !== "succeeded") throw new Error(String(run.output?.error ?? `maintenance check ${run.status}`));
  return run.output;
}

function kept(keep) {
  return keep ? "on" : "off";
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function isActive(entries) {
  return Object.values(entries ?? {}).some((entry) => entry.state === "queued" || entry.state === "running");
}

function janitorCounts(jobs) {
  const entries = Object.values(jobs ?? {});
  if (entries.length === 0) return null;
  const count = (name) => entries.filter((entry) => entry.state === name).length;
  return `SonarQube janitor: ${count("merged")} merged, ${count("blocked")} blocked, ${count("failed")} failed`;
}

/** " (PR [#3](url))" for a Discord message, or nothing without a pull request. */
function prMention(entry) {
  return prOf(entry) ? ` (PR ${prLink(entry)})` : "";
}

/**
 * The morning report as two Discord cards: the handover card (green when nothing needs a human, else amber,
 * linking to the report), then the report's flags, "What went wrong" and "Needs a human" sections.
 */
export function morningReportCards(markdown, state, { discordApprovals, now } = {}) {
  const { greeting, bullets, needsHuman } = handoverCard(state, { discordApprovals, now });
  const signOff = crewSignOff(state);
  const details = String(markdown ?? "")
    .split(/^(?=## )/m)
    .filter((section) => DETAIL_SECTIONS.has(section.split("\n")[0].slice(3).trim()))
    .map((section) => section.replace(`_${signOff}_`, "").trim())
    .join("\n\n");
  const color = needsHuman ? COLORS.held : COLORS.merged;
  return [
    {
      title: `☀️ Morning report: shift ${state.shiftId}`,
      description: [`**${greeting}**`, "", ...bullets.map((bullet) => `- ${bullet}`)].join("\n"),
      color,
      url: reportUrl(state.shiftId, state.githubRepository),
      footer: signOff
    },
    { title: "Details", description: markdownForDiscord(details), color }
  ];
}

/**
 * The shift supervisor. Runs maintenance checks every `intervalMinutes`, queues newly approved flags and
 * runs them one at a time with the flag workflow, for `hours` from the shift's first start. When a check
 * finds no flag due, queued or running, the SonarQube janitor reads the open issues on main under
 * the app's src folder and queues one janitor job per file (see planJanitorJobs); flags always go first. Running it
 * again with the same `shiftId` resumes the shift. State lives in `runs/<shiftId>/shift.json` (`flags` and
 * the janitor's `jobs`).
 * `notifier` (from `createDiscordNotifier`), when enabled, receives short live updates and the morning report
 * at the end, as colour-coded cards when it has `postEmbed` (else as text); a failed post is logged as a
 * Supervisor line and never stops the shift. `sonarProjectKey` adds SonarQube branch links to the cards.
 * `discordApprovals` (from `createDiscordApprovals`), when enabled, asks Discord to approve flags that
 * are consistent but not yet approved (see findRetirementCandidates), at most two new requests per check
 * and once per flag per shift; a ✅ from a listed approver makes the flag due at once, and the request gets
 * a reply when the flag merges or is blocked. Requests and results live in `discord-approvals.json`.
 * Every flag and job with a pull request records it as `pr` (`{ number, url }`) as soon as it is opened.
 * At the end the report pack (see writeReportPack) is written to `runs/<shiftId>/report/` and posted to Discord.
 * `deps.synthesiseVoice` and `deps.svgToPng`, when given, add the voice note's mp3 and the comic's PNG.
 * `githubRepository` (`owner/repo`), when given, is recorded in the shift's state so that the report's and the
 * cards' commit and report links point at that repository; so is a configured test command, for the report's wording.
 */
export async function runShift({
  root, shiftId, hours = 6, intervalMinutes = 10, now = Date.now, sleep = defaultSleep,
  deps, model, log: listener, print, notifier, discordApprovals, sonarProjectKey, githubRepository
}) {
  if (!(typeof hours === "number" && hours > 0)) throw new TypeError("hours must be a positive number");
  if (!(typeof intervalMinutes === "number" && intervalMinutes > 0)) throw new TypeError("intervalMinutes must be a positive number");
  const clock = () => Number(now());
  const runFlagWorkflow = deps.runFlagWorkflow ?? defaultRunFlagWorkflow;
  const runJanitorWorkflow = deps.runJanitorWorkflow ?? defaultRunJanitorWorkflow;
  const shiftDir = await resolveRunDirectory(`runs/${shiftId}`, join(root, "runs"));
  await mkdir(shiftDir, { recursive: true });
  const lock = await acquireLock(shiftDir);
  try {
    const log = createShiftLog({ dir: shiftDir, now: clock, print, listener });
    const statePath = join(shiftDir, "shift.json");
    const flagDir = (name) => join(shiftDir, "flags", name);
    const jobRoot = (name) => join(shiftDir, "jobs", name);
    const jobDir = (name, attempt) => join(jobRoot(name), `attempt-${attempt}`);
    let state = await readJson(statePath);
    if (state) state.jobs ??= {};
    const recorded = {
      ...(githubRepository ? { githubRepository } : {}),
      ...(CONFIG.commands.test ? { testCommand: testCommandText(CONFIG) } : {})
    };
    const commit = (result) => commitLink(result, githubRepository ?? state?.githubRepository);
    const save = async () => {
      state.updatedAt = iso(clock());
      await writeJsonAtomic(statePath, state);
    };
    const report = async () => {
      try {
        return await writeMorningReport(shiftDir, { now: clock() });
      } catch (error) {
        await log("Supervisor", `could not write the morning report: ${error.message}`, { error: true });
        return null;
      }
    };
    // Discord is a courtesy: a post that fails (or a notifier that throws) is logged once and the shift goes on.
    // `card` is the colour-coded version of `content`, used when the notifier can post embeds.
    const notify = async (content, card) => {
      if (!notifier?.enabled) return;
      let result;
      try {
        result = card && typeof notifier.postEmbed === "function" ? await notifier.postEmbed(card) : await notifier.post(content);
      } catch {
        result = { ok: false, reason: "the notifier threw an error" };
      }
      if (!result?.ok) {
        await log("Supervisor", `Discord post failed: ${result?.reason ?? "no reason given"}`, { discord: "failed" });
      }
    };
    const sonarLink = (branch) => (sonarProjectKey ? sonarBranchUrl(sonarProjectKey, branch) : null);
    const linkFields = (entry, branch) => {
      const { result } = entry;
      const pr = prOf(entry);
      return [
        ...(result?.merge?.status === "merged" && result.merge.sha ? [{ name: "Commit on main", value: commit(result), inline: true }] : []),
        ...(pr ? [{ name: "Pull request", value: prLink(entry), inline: true }] : []),
        { name: "Branch", value: `\`${branch}\``, inline: true },
        ...(pr && sonarProjectKey
          ? [{ name: "SonarQube", value: `[PR #${pr.number} gate](${sonarPullRequestUrl(sonarProjectKey, pr.number)})`, inline: true }]
          : [])
      ];
    };
    // The shift log, which also notes the pull request on the flag or job as soon as the crew opens it.
    const logFor = (entry) => (role, message, data) => {
      if (data?.prNumber) entry.pr = { number: data.prNumber, url: data.prUrl };
      return log(role, message, data);
    };
    const outcomeCard = ({ title, description, entry, branch }) => {
      const sha = entry.result?.merge?.status === "merged" ? entry.result.merge.sha : null;
      const color = { merged: COLORS.merged, blocked: COLORS.held }[entry.state] ?? COLORS.failed;
      return { title, description, color, url: sha ? commitUrl(sha, state.githubRepository) : prOf(entry)?.url, fields: linkFields(entry, branch) };
    };

    // Discord approvals: requests and results survive a restart in discord-approvals.json.
    const approvalsOn = Boolean(discordApprovals?.enabled);
    const approvalsPath = join(shiftDir, "discord-approvals.json");
    const approvalState = approvalsOn ? ((await readJson(approvalsPath)) ?? { shiftId, requests: {} }) : null;
    if (approvalState) approvalState.requests ??= {};
    const saveApprovals = async () => {
      approvalState.updatedAt = iso(clock());
      await writeJsonAtomic(approvalsPath, approvalState);
    };

    if (lock.previousPid) await log("Supervisor", `took over the lock from process ${lock.previousPid}, which is no longer running`);

    let resumeFlag = null;
    let resumeJob = null;
    if (state) {
      state.hours = hours;
      state.intervalMinutes = intervalMinutes;
      Object.assign(state, recorded);
      const endMs = Date.parse(state.startedAt) + hours * 3_600_000;
      if (state.finishedAt && clock() >= endMs) {
        if (state.delivery && (!state.delivery.cards || !state.delivery.pack)) {
          await log("Supervisor", `shift ${shiftId} finished at ${localTime(state.finishedAt)}, but its report was not fully sent; sending the rest`);
          await deliverReport();
          return state;
        }
        await log("Supervisor", `shift ${shiftId} already finished at ${localTime(state.finishedAt)}; nothing to do`);
        await report();
        return state;
      }
      state.finishedAt = null;
      state.delivery = null;
      resumeFlag = Object.entries(state.flags).find(([, entry]) => entry.state === "running")?.[0] ?? null;
      resumeJob = resumeFlag ? null : Object.entries(state.jobs).find(([, entry]) => entry.state === "running")?.[0] ?? null;
      let resumedStep = null;
      if (resumeFlag) resumedStep = await lastFinishedStep(flagDir(resumeFlag));
      else if (resumeJob) resumedStep = await lastFinishedStep(jobDir(resumeJob, state.jobs[resumeJob].attempts ?? 1));
      state.restarts.push(resumeJob
        ? { at: iso(clock()), resumedFlag: null, resumedJob: resumeJob, resumedStep }
        : { at: iso(clock()), resumedFlag: resumeFlag, resumedStep });
      await save();
      const from = resumedStep ? `after step ${resumedStep}` : "from its first step";
      let what = "no flag was in progress";
      if (resumeFlag) what = `\`${resumeFlag}\` ${from}`;
      else if (resumeJob) what = `the SonarQube janitor job \`${resumeJob}\` ${from}`;
      await log("Supervisor", `process stopped earlier; resuming (restart ${state.restarts.length}): ${what}`, {
        restart: state.restarts.length, resumedFlag: resumeFlag, ...(resumeJob ? { resumedJob: resumeJob } : {}), resumedStep
      });
      const restartText = `${resumeFlag || resumeJob ? `picking up ${what}` : "no flag was in progress"}. Finished flags and jobs will not be redone.`;
      await notify(`🔁 Night shift **${shiftId}** is back after a restart (restart ${state.restarts.length}): ${restartText}`, {
        title: `🔁 Night shift ${shiftId} is back after a restart`, color: COLORS.failed,
        description: `Restart ${state.restarts.length}: ${restartText}`
      });
    } else {
      state = {
        shiftId, startedAt: iso(clock()), hours, intervalMinutes, updatedAt: null, finishedAt: null,
        mainGate: null, checks: [], restarts: [], flags: {}, jobs: {}, ...recorded
      };
      await save();
      await log("Supervisor", `shift ${shiftId} started: ${hours} h, a check every ${intervalMinutes} min`, { hours, intervalMinutes });
      await notify(`🌙 Night shift **${shiftId}** started: ${hours} h on duty, checking for approved flag retirements every ${intervalMinutes} min.`, {
        title: `🌙 Night shift ${shiftId} started`, color: COLORS.info,
        description: `${hours} h on duty, checking for approved flag retirements every ${intervalMinutes} min.`
      });
    }

    const startMs = Date.parse(state.startedAt);
    const endMs = startMs + hours * 3_600_000;
    const intervalMs = intervalMinutes * 60_000;
    let gateBlocked = state.mainGate?.status === "failed";

    async function check({ final = false } = {}) {
      const at = clock();
      const number = state.checks.length + 1;
      const minutesSinceStart = Math.max(0, (at - startMs) / 60_000);
      let output;
      try {
        output = await runMaintenanceCheck({ deps, minutesSinceStart });
      } catch (error) {
        state.checks.push({ number, at: iso(at), final, error: error.message });
        await save();
        await log("Supervisor", `check ${number} failed: ${error.message}`, { check: number, error: true });
        return;
      }
      const { plan, mainGate, approvedAfter } = output;
      const discord = await discordRound({ at, minutesSinceStart, candidates: output.candidates ?? [], final });
      const queued = [];
      for (const { name, keep, legacyTests } of plan.due) {
        if (state.flags[name]) continue;
        state.flags[name] = {
          state: "queued", keep, ...(legacyTests ? { legacyTests } : {}), approvedAfterMinutes: approvedAfter[name] ?? null,
          queuedAt: iso(at), startedAt: null, finishedAt: null, result: null
        };
        queued.push(name);
      }
      // Approved in Discord: due at once. A flag skipped earlier as unapproved is queued now; one skipped as
      // already removed from the code stays skipped.
      for (const { name, keep, legacyTests, request } of discord.approved) {
        if (state.flags[name] && (state.flags[name].state !== "skipped" || state.flags[name].reason === ALREADY_REMOVED)) continue;
        state.flags[name] = {
          state: "queued", keep, ...(legacyTests ? { legacyTests } : {}), approvedAfterMinutes: request.approvedAfterMinutes,
          approvedVia: "discord", approvedBy: request.approvedBy,
          queuedAt: iso(at), startedAt: null, finishedAt: null, result: null
        };
        queued.push(name);
      }
      const waitingCount = plan.waiting.length + discord.waiting.length;
      const skipped = [];
      for (const { name, reason } of plan.skipped) {
        if (state.flags[name] || name === "(invalid name)" || discord.waiting.includes(name)) continue;
        state.flags[name] = {
          state: "skipped", reason, approvedAfterMinutes: approvedAfter[name] ?? null,
          queuedAt: null, startedAt: null, finishedAt: iso(at), result: null
        };
        skipped.push({ name, reason });
      }
      await applyMainGate(mainGate, at, {
        // A check logs the failed gate on every check while it stays red; the card is still posted once.
        logWhileRed: true,
        afterUpdate: async () => {
          state.checks.push({
            number, at: iso(at), final, minutesSinceStart: Math.round(minutesSinceStart), mainGate: mainGate.status,
            queued, skipped: skipped.map(({ name }) => name), waiting: waitingCount, durationMs: output.durationMs ?? null
          });
          await save();

          const news = [];
          if (queued.length > 0) news.push(`queued ${queued.map((name) => `\`${name}\` (keep ${kept(state.flags[name].keep)})`).join(", ")}`);
          if (skipped.length > 0) news.push(`skipped ${skipped.map(({ name }) => `\`${name}\``).join(", ")}`);
          await log("Supervisor", `${final ? "final check" : `check ${number}`}: ${news.length > 0 ? news.join("; ") : "nothing new"}; ` +
            `${waitingCount} waiting for approval; main gate ${mainGate.status}`, {
            check: number, queued, skipped: skipped.map(({ name }) => name), waiting: waitingCount, mainGate: mainGate.status
          });
          for (const { name, reason } of skipped) await log("Supervisor", `skipped \`${name}\`: ${reason}`, { flag: name });
        }
      });
      if (!final && !gateBlocked) await planJanitor(at);
      return true;
    }

    /**
     * What follows a reading of the gate on main, from a check or just before a job starts: records it in
     * `state.mainGate` and `gateBlocked`, runs `afterUpdate`, then, when the gate is red, logs it (when it turns
     * red, or on every reading with `logWhileRed`) and posts the Discord card once, when it turns red.
     */
    async function applyMainGate(mainGate, at, { afterUpdate, logWhileRed = false } = {}) {
      state.mainGate = { status: mainGate.status, at: iso(at), url: mainGate.url ?? null, metrics: mainGate.metrics ?? [] };
      const gateWasBlocked = gateBlocked;
      gateBlocked = mainGate.status === "failed";
      if (afterUpdate) await afterUpdate();
      if (!gateBlocked || (gateWasBlocked && !logWhileRed)) return;
      await log("SonarQube", `the gate on main failed${mainGate.metrics?.length ? ` (${mainGate.metrics.join(", ")})` : ""}; no new flags start until it passes`, {
        mainGate: "failed"
      });
      // Posted when the gate turns red, not on every reading while it stays red.
      if (!gateWasBlocked) {
        const metrics = mainGate.metrics?.length ? ` (${mainGate.metrics.join(", ")})` : "";
        await notify(`🚦 The SonarQube gate on main is failing${metrics}. No new flags start until it passes.`, {
          title: "🚦 The SonarQube gate on main is failing", color: COLORS.held,
          description: `Failing${metrics}. No new flags start until it passes.`,
          url: sonarLink("main") ?? undefined,
          fields: sonarLink("main") ? [{ name: "SonarQube", value: `[main gate](${sonarLink("main")})` }] : []
        });
      }
    }

    /**
     * Reads the gate on main just before a queued job starts, so a red main stops the next merge without
     * waiting for the next check. Not a check: nothing goes into `state.checks`. A reading that throws is
     * logged and the last known gate stands.
     */
    async function rereadMainGate() {
      let mainGate;
      try {
        mainGate = await deps.readMainGate();
        if (typeof mainGate?.status !== "string") throw new Error("the reading has no status");
      } catch (error) {
        await log("Supervisor", `could not read the gate on main before the next job: ${error.message}; going on with the last known gate`, {
          error: true
        });
        return;
      }
      await applyMainGate(mainGate, clock(), { afterUpdate: save });
    }

    /**
     * One check's Discord approvals: polls the pending requests, posts requests for new candidates (not on
     * the final check), and returns the flags approved with a ✅ that are still candidates, plus the names of
     * candidates still waiting for one. Discord failures are logged and never stop the check.
     */
    async function discordRound({ at, minutesSinceStart, candidates, final }) {
      if (!approvalsOn) return { approved: [], waiting: [] };
      const requests = approvalState.requests;
      const current = new Map(candidates.map((candidate) => [candidate.name, candidate]));
      for (const [name, request] of Object.entries(requests)) {
        if (request.status !== "pending" || !current.has(name)) continue;
        let result;
        try {
          result = await discordApprovals.read(request.messageId);
        } catch {
          result = { approved: false, error: "reading the reactions threw an error" };
        }
        if (result?.approved) {
          Object.assign(request, {
            status: "approved", approvedBy: String(result.approvedBy), approvedAt: iso(at),
            approvedAfterMinutes: Math.round(minutesSinceStart), error: null
          });
          await saveApprovals();
          await log("Supervisor", `Discord ✅ from ${request.approvedBy} approved retiring ${name}`, {
            flag: name, discord: "approved", approvedBy: request.approvedBy
          });
        } else if (result?.error && result.error !== request.error) {
          request.error = result.error;
          await saveApprovals();
          await log("Supervisor", `could not read the Discord approval for \`${name}\`: ${result.error}`, { flag: name, discord: "failed" });
        }
      }
      let posted = 0;
      for (const { name, keep } of final ? [] : candidates) {
        if (posted >= maxApprovalRequestsPerCheck) break;
        const earlier = requests[name];
        if (earlier && (earlier.status !== "unposted" || (earlier.attempts ?? 0) >= maxApprovalPostAttempts)) continue;
        if (state.flags[name] && state.flags[name].state !== "skipped") continue;
        posted += 1;
        let files = [];
        try {
          files = [...new Set((await deps.grepFlag({ flag: name })).map((hit) => String(hit).split(":")[0]))].sort(compareCodeUnits);
        } catch {
          files = []; // the request still goes out, without the file list
        }
        try {
          const messageId = await discordApprovals.request({ flag: name, keep, files });
          requests[name] = {
            status: "pending", keep, files, messageId, requestedAt: iso(at),
            approvedBy: null, approvedAt: null, approvedAfterMinutes: null, error: null
          };
          await saveApprovals();
          await log("Supervisor", `asked Discord to approve retiring \`${name}\` (keep ${kept(keep)})`, { flag: name, discord: "requested" });
        } catch (error) {
          const attempts = (earlier?.attempts ?? 0) + 1;
          requests[name] = { status: "unposted", keep, files, attempts, requestedAt: null, error: error.message };
          await saveApprovals();
          await log("Supervisor", `could not ask Discord to approve \`${name}\` (attempt ${attempts}): ${error.message}`, {
            flag: name, discord: "failed"
          });
        }
      }
      const approved = Object.entries(requests)
        .filter(([name, request]) => request.status === "approved" && current.has(name))
        .map(([name, request]) => ({ name, keep: current.get(name).keep, legacyTests: current.get(name).legacyTests, request }));
      const waiting = candidates.map(({ name }) => name).filter((name) => !approved.some((entry) => entry.name === name));
      return { approved, waiting };
    }

    // Answers a Discord approval request once its flag has merged, or is blocked or failed.
    async function replyInDiscord(name, entry) {
      const request = approvalState?.requests[name];
      if (!approvalsOn || request?.status !== "approved" || !request.messageId || request.reply) return;
      if (!["merged", "blocked", "failed"].includes(entry.state)) return;
      const branch = entry.result?.branch ?? `night-shift/${name}`;
      const content = entry.state === "merged"
        ? `✅ \`${name}\` is retired: merged into main as ${commit(entry.result)}${prMention(entry)}. Thanks for the approval.`
        : `⚠️ \`${name}\` is ${entry.state}: ${needsHumanReason({ name, ...entry })}. It needs a human; branch \`${branch}\`${prMention(entry)}.`;
      let result;
      try {
        result = await discordApprovals.reply(request.messageId, content);
      } catch {
        result = { ok: false, error: "the reply threw an error" };
      }
      request.reply = { outcome: entry.state, at: iso(clock()), ok: Boolean(result?.ok) };
      await saveApprovals();
      if (!result?.ok) {
        await log("Supervisor", `Discord reply about \`${name}\` failed: ${result?.error ?? "no reason given"}`, { flag: name, discord: "failed" });
      }
    }

    // The SonarQube janitor works only while no flag is due, queued or running, and no janitor job is waiting. New jobs
    // carry the shift's start (`sonar-<file stem>-<MMDD-HHmm>`), so their branches never clash with an earlier night's.
    async function planJanitor(at) {
      if (typeof deps.readMainIssues !== "function" || isActive(state.flags) || isActive(state.jobs)) return;
      let issues;
      try {
        issues = await deps.readMainIssues();
      } catch (error) {
        await log("Supervisor", `SonarQube janitor could not read the open issues on main: ${error.message}`, { error: true });
        return;
      }
      const { queue } = planJanitorJobs(issues, state.jobs, shiftTag(state.startedAt));
      if (queue.length === 0) return;
      for (const { name, file, issues: fileIssues, attempt } of queue) {
        const previous = state.jobs[name];
        const earlierAttempts = previous
          ? [...(previous.earlierAttempts ?? []), {
            attempt: previous.attempts ?? 1, state: previous.state, startedAt: previous.startedAt, finishedAt: previous.finishedAt,
            result: previous.result
          }]
          : [];
        state.jobs[name] = {
          state: "queued", file, issues: fileIssues, attempts: attempt, earlierAttempts,
          queuedAt: iso(at), startedAt: null, finishedAt: null, result: null
        };
      }
      const names = queue.map(({ name }) => name);
      state.checks.at(-1).janitorQueued = names;
      await save();
      await log("Supervisor", `SonarQube janitor: no flag is due, so queued ${queue.map(({ name, file, issues: fileIssues, attempt }) =>
        `\`${name}\` (${plural(fileIssues.length, "issue")} in \`${file}\`${attempt > 1 ? `, attempt ${attempt}` : ""})`).join(", ")}`, {
        janitorQueued: names
      });
    }

    // True when git grep finds the flag nowhere in the searched files (src, test, app.alsoSearch) on origin/main. A grep
    // that fails answers false: the flag workflow then starts and records the failure itself.
    async function alreadyRemoved(name) {
      try {
        return (await deps.grepFlag({ flag: name })).length === 0;
      } catch {
        return false;
      }
    }

    async function runFlag(name, { resume }) {
      const entry = state.flags[name];
      // Checked when the flag is about to start, not when it was queued: an earlier flag may have removed it.
      // A resumed flag is not checked, since its own merge may be what removed it.
      if (!resume && await alreadyRemoved(name)) {
        entry.state = "skipped";
        entry.reason = ALREADY_REMOVED;
        entry.finishedAt = iso(clock());
        await save();
        await log("Supervisor", `skipped \`${name}\`: ${ALREADY_REMOVED}`, { flag: name });
        await report();
        return;
      }
      entry.state = "running";
      entry.startedAt ??= iso(clock());
      await save();
      if (!resume) await log("Supervisor", `starting \`${name}\` (keep ${kept(entry.keep)})`, { flag: name });
      let outcome;
      try {
        outcome = await runFlagWorkflow({
          directory: flagDir(name), flag: name, keep: entry.keep, ...(entry.legacyTests ? { legacyTests: entry.legacyTests } : {}),
          model, deps, resume, log: logFor(entry)
        });
      } catch (error) {
        outcome = { status: "failed", error: error.message, step: null };
      }
      if (outcome.status === "succeeded") {
        entry.state = outcome.output.outcome;
        entry.result = outcome.output;
      } else {
        entry.state = "failed";
        entry.result = { error: outcome.error ?? "the workflow failed", step: outcome.step ?? null };
      }
      entry.finishedAt = iso(clock());
      await save();
      const sha = entry.result?.merge?.sha;
      await log("Supervisor", `\`${name}\` is ${entry.state}${entry.state === "merged" ? ` (${shortSha(sha)} on main)` : ""}` +
        `${entry.result?.error ? `: ${entry.result.error}` : ""}${prNote(prOf(entry)?.number, prOf(entry)?.url)}`,
      { flag: name, outcome: entry.state, sha: sha ?? null });
      await report();
      const branch = entry.result?.branch ?? `night-shift/${name}`;
      if (entry.state === "merged") {
        await notify(`✅ \`${name}\` merged into main: ${commit(entry.result)}${prMention(entry)}`, outcomeCard({
          title: `✅ ${name} merged into main`, entry, branch,
          description: `Retired \`${name}\` (kept ${kept(entry.keep)})${entry.approvedVia === "discord" ? `, approved in Discord by ${entry.approvedBy}` : ""}.`
        }));
      } else if (entry.state === "blocked" || entry.state === "failed") {
        await notify(`⚠️ \`${name}\` ${entry.state}: ${needsHumanReason({ name, ...entry })}.${prMention(entry)}`, outcomeCard({
          title: `⚠️ ${name} ${entry.state}`, entry, branch, description: `${needsHumanReason({ name, ...entry })}.`
        }));
      }
      await replyInDiscord(name, entry);
    }

    async function runJob(name, { resume }) {
      const entry = state.jobs[name];
      const attempt = entry.attempts ?? 1;
      entry.state = "running";
      entry.startedAt ??= iso(clock());
      await save();
      if (!resume) {
        await log("Supervisor", `SonarQube janitor starting \`${name}\`: ${plural(entry.issues.length, "issue")} in \`${entry.file}\`` +
          `${attempt > 1 ? ` (attempt ${attempt})` : ""}`, { job: name });
      }
      let outcome;
      try {
        outcome = await runJanitorWorkflow({
          directory: jobDir(name, attempt), workDir: join(jobRoot(name), "work"), fresh: attempt > 1,
          job: name, file: entry.file, issues: entry.issues, model, deps, resume, log: logFor(entry)
        });
      } catch (error) {
        outcome = { status: "failed", error: error.message, step: null };
      }
      if (outcome.status === "succeeded") {
        entry.state = outcome.output.outcome;
        entry.result = outcome.output;
      } else {
        entry.state = "failed";
        entry.result = { error: outcome.error ?? "the workflow failed", step: outcome.step ?? null };
      }
      entry.finishedAt = iso(clock());
      await save();
      const sha = entry.result?.merge?.sha;
      await log("Supervisor", `SonarQube janitor: \`${name}\` is ${entry.state}` +
        `${entry.state === "merged" ? ` (${shortSha(sha)} on main, ${plural(entry.result.fixedIssues?.length ?? 0, "issue")} fixed)` : ""}` +
        `${entry.result?.error ? `: ${entry.result.error}` : ""}${prNote(prOf(entry)?.number, prOf(entry)?.url)}`,
      { job: name, outcome: entry.state, sha: sha ?? null });
      await report();
      const branch = entry.result?.branch ?? `night-shift/${name}`;
      if (entry.state === "merged") {
        const fixed = `${plural(entry.result.fixedIssues?.length ?? 0, "issue")} fixed in \`${entry.file}\``;
        await notify(`🧹 SonarQube janitor merged \`${name}\` (${fixed}): ${commit(entry.result)}${prMention(entry)}`, outcomeCard({
          title: `🧹 SonarQube janitor merged ${name}`, entry, branch, description: `${fixed}.`
        }));
      } else if (entry.state === "blocked" || entry.state === "failed") {
        await notify(`⚠️ SonarQube janitor \`${name}\` ${entry.state}: ${needsHumanReason({ name, ...entry })}.${prMention(entry)}`, outcomeCard({
          title: `⚠️ SonarQube janitor ${name} ${entry.state}`, entry, branch, description: `${needsHumanReason({ name, ...entry })}.`
        }));
      }
    }

    // The report in its other formats. Each part is a courtesy: a failure is logged once and the shift still ends.
    async function sendReportPack() {
      const failed = (what, reason) => log("Supervisor", `report pack: ${what} failed: ${reason}`, { reportPack: "failed" });
      let pack;
      try {
        pack = await writeReportPack(shiftDir, { now: clock(), synthesise: deps.synthesiseVoice });
      } catch (error) {
        await failed("writing it", error.message);
        return;
      }
      const { files, errors } = pack;
      for (const { format, message } of errors) await failed(format, message);
      if (deps.svgToPng && files["comic.svg"]) {
        const png = join(shiftDir, "report", "comic.png");
        let result;
        try {
          await rm(png, { force: true });
          result = await deps.svgToPng(files["comic.svg"], png, { width: 1600, height: 900 });
        } catch (error) {
          result = { ok: false, reason: error.message };
        }
        if (result?.ok) files["comic.png"] = png;
        else await failed("comic.png", result?.reason ?? "no reason given");
      }
      const attachments = PACK_ATTACHMENTS.filter((name) => files[name]).map((name) => ({ path: files[name], name }));
      if (!notifier?.enabled || typeof notifier.postFiles !== "function" || attachments.length === 0) return;
      let result;
      try {
        result = await notifier.postFiles({ content: PACK_MESSAGE, files: attachments });
      } catch {
        result = { ok: false, reason: "the notifier threw an error" };
      }
      if (!result?.ok) await failed("posting it to Discord", result?.reason ?? "no reason given");
    }

    function flagCounts() {
      const flags = Object.values(state.flags);
      return { flags, count: (name) => flags.filter((entry) => entry.state === name).length };
    }

    // The closing part of a shift: the report cards, then the report pack. Each part is saved as sent in `state.delivery`,
    // so a restart after the end sends only what is missing. The one message that was in flight when the process died
    // may be sent a second time; nothing else is.
    async function deliverReport() {
      if (!state.delivery.cards) {
        const { count } = flagCounts();
        const morningReport = await report();
        const summary = `${count("merged")} merged, ${count("blocked")} blocked, ${count("failed")} failed, ${count("skipped")} skipped.` +
          `${janitorCounts(state.jobs) ? ` ${janitorCounts(state.jobs)}.` : ""}`;
        if (morningReport) {
          const [handover, details] = morningReportCards(morningReport.text, morningReport.state, morningReport);
          await notify(`${handover.title}\n${handover.description}\n${handover.url}`, handover);
          await notify(details.description, details);
        } else {
          // Without a report there is no handover card, so this is how Discord learns the shift is over.
          await notify(`☀️ Night shift **${shiftId}** finished: ${summary}`, {
            title: `☀️ Night shift ${shiftId} finished`, color: COLORS.info, description: summary
          });
        }
        state.delivery.cards = iso(clock());
        await save();
      }
      if (!state.delivery.pack) {
        await sendReportPack();
        state.delivery.pack = iso(clock());
        await save();
      }
    }

    if (resumeFlag) await runFlag(resumeFlag, { resume: true });
    if (resumeJob) await runJob(resumeJob, { resume: true });

    let lastCheck = -Infinity;
    for (;;) {
      if (clock() >= endMs) break;
      // True when this turn's check has just read the gate on main.
      let gateRead = false;
      if (clock() - lastCheck >= intervalMs) {
        lastCheck = clock();
        gateRead = (await check()) === true;
      }
      if (clock() >= endMs) break;
      // Flags always go before janitor jobs.
      const nextFlag = Object.entries(state.flags).find(([, entry]) => entry.state === "queued")?.[0];
      const nextJob = nextFlag ? null : Object.entries(state.jobs).find(([, entry]) => entry.state === "queued")?.[0];
      if ((nextFlag || nextJob) && !gateBlocked && !gateRead) await rereadMainGate();
      if ((nextFlag || nextJob) && !gateBlocked) {
        if (nextFlag) await runFlag(nextFlag, { resume: false });
        else await runJob(nextJob, { resume: false });
        continue;
      }
      const wait = Math.min(lastCheck + intervalMs, endMs) - clock();
      if (wait > 0) await sleep(wait);
    }

    await check({ final: true });
    state.finishedAt = iso(clock());
    state.delivery = { cards: null, pack: null };
    if (sonarProjectKey) state.sonarProjectKey = sonarProjectKey;
    await save();
    const { count, flags } = flagCounts();
    await log("Supervisor", `shift over: ${count("merged")} merged, ${count("blocked")} blocked, ${count("failed")} failed, ` +
      `${count("skipped")} skipped, ${flags.filter((entry) => !finishedStates.has(entry.state)).length} not started; ` +
      `${janitorCounts(state.jobs) ? `${janitorCounts(state.jobs)}; ` : ""}` +
      `${state.checks.length} checks, ${state.restarts.length} restarts`);
    await deliverReport();
    return state;
  } finally {
    await releaseLock(lock.path);
  }
}
