import { appendFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  AgentWorkflowRunner, defineWorkflow, inputStep, InMemoryOmegaDurableTaskJournalStore, OmegaRuntime,
  outputStep, tool, ToolRegistry, toolStep
} from "@future-agi/omega-core";
import { planFlags } from "./flag-plan.mjs";
import { FLAG_STEPS, runFlagWorkflow as defaultRunFlagWorkflow, shortSha } from "./flag-workflow.mjs";
import { markdownForDiscord } from "./discord.mjs";
import { planJanitorJobs } from "./janitor-plan.mjs";
import { runJanitorWorkflow as defaultRunJanitorWorkflow } from "./janitor-workflow.mjs";
import { commitLink, localTime, needsHumanReason, writeMorningReport } from "./morning-report.mjs";
import { resolveRunDirectory } from "./run-directory.mjs";

export const ROLES = ["Supervisor", "Scout", "Tirion", "Checks", "SonarQube", "Gatekeeper", "Merger", "Reviewer"];
const finishedStates = new Set(["merged", "blocked", "failed", "skipped"]);
const reservedLogKeys = new Set(["at", "role", "message"]);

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
      const approvedAfter = Object.fromEntries((approvals.flags ?? [])
        .filter((flag) => typeof flag?.name === "string")
        .map((flag) => [flag.name, typeof flag.approvedAfterMinutes === "number" ? flag.approvedAfterMinutes : null]));
      return JSON.parse(JSON.stringify({ plan, mainGate, approvedAfter, durationMs: Date.now() - started }));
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

/**
 * The shift supervisor. Runs maintenance checks every `intervalMinutes`, queues newly approved flags and
 * runs them one at a time with the flag workflow, for `hours` from the shift's first start. When a check
 * finds no flag due, queued or running, the SonarQube janitor reads the open issues on main under
 * sample-app/src and queues one janitor job per file (see planJanitorJobs); flags always go first. Running it
 * again with the same `shiftId` resumes the shift. State lives in `runs/<shiftId>/shift.json` (`flags` and
 * the janitor's `jobs`).
 * `notifier` (from `createDiscordNotifier`), when enabled, receives short live updates and the morning report
 * at the end; a failed post is logged as a Supervisor line and never stops the shift.
 */
export async function runShift({
  root, shiftId, hours = 6, intervalMinutes = 10, now = Date.now, sleep = defaultSleep,
  deps, model, log: listener, print, notifier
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
    const save = async () => {
      state.updatedAt = iso(clock());
      await writeJsonAtomic(statePath, state);
    };
    const report = async () => {
      try {
        return (await writeMorningReport(shiftDir)).text;
      } catch (error) {
        await log("Supervisor", `could not write the morning report: ${error.message}`, { error: true });
        return null;
      }
    };
    // Discord is a courtesy: a post that fails (or a notifier that throws) is logged once and the shift goes on.
    const notify = async (content) => {
      if (!notifier?.enabled) return;
      let result;
      try {
        result = await notifier.post(content);
      } catch {
        result = { ok: false, reason: "the notifier threw an error" };
      }
      if (!result?.ok) {
        await log("Supervisor", `Discord post failed: ${result?.reason ?? "no reason given"}`, { discord: "failed" });
      }
    };

    if (lock.previousPid) await log("Supervisor", `took over the lock from process ${lock.previousPid}, which is no longer running`);

    let resumeFlag = null;
    let resumeJob = null;
    if (state) {
      state.hours = hours;
      state.intervalMinutes = intervalMinutes;
      const endMs = Date.parse(state.startedAt) + hours * 3_600_000;
      if (state.finishedAt && clock() >= endMs) {
        await log("Supervisor", `shift ${shiftId} already finished at ${localTime(state.finishedAt)}; nothing to do`);
        await report();
        return state;
      }
      state.finishedAt = null;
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
      await notify(`🔁 Night shift **${shiftId}** is back after a restart (restart ${state.restarts.length}): ` +
        `${resumeFlag || resumeJob ? `picking up ${what}` : "no flag was in progress"}. Finished flags and jobs will not be redone.`);
    } else {
      state = {
        shiftId, startedAt: iso(clock()), hours, intervalMinutes, updatedAt: null, finishedAt: null,
        mainGate: null, checks: [], restarts: [], flags: {}, jobs: {}
      };
      await save();
      await log("Supervisor", `shift ${shiftId} started: ${hours} h, a check every ${intervalMinutes} min`, { hours, intervalMinutes });
      await notify(`🌙 Night shift **${shiftId}** started: ${hours} h on duty, checking for approved flag retirements every ${intervalMinutes} min.`);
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
      const queued = [];
      for (const { name, keep } of plan.due) {
        if (state.flags[name]) continue;
        state.flags[name] = {
          state: "queued", keep, approvedAfterMinutes: approvedAfter[name] ?? null,
          queuedAt: iso(at), startedAt: null, finishedAt: null, result: null
        };
        queued.push(name);
      }
      const skipped = [];
      for (const { name, reason } of plan.skipped) {
        if (state.flags[name] || name === "(invalid name)") continue;
        state.flags[name] = {
          state: "skipped", reason, approvedAfterMinutes: approvedAfter[name] ?? null,
          queuedAt: null, startedAt: null, finishedAt: iso(at), result: null
        };
        skipped.push({ name, reason });
      }
      state.mainGate = { status: mainGate.status, at: iso(at), url: mainGate.url ?? null, metrics: mainGate.metrics ?? [] };
      const gateWasBlocked = gateBlocked;
      gateBlocked = mainGate.status === "failed";
      state.checks.push({
        number, at: iso(at), final, minutesSinceStart: Math.round(minutesSinceStart), mainGate: mainGate.status,
        queued, skipped: skipped.map(({ name }) => name), waiting: plan.waiting.length, durationMs: output.durationMs ?? null
      });
      await save();

      const news = [];
      if (queued.length > 0) news.push(`queued ${queued.map((name) => `\`${name}\` (keep ${kept(state.flags[name].keep)})`).join(", ")}`);
      if (skipped.length > 0) news.push(`skipped ${skipped.map(({ name }) => `\`${name}\``).join(", ")}`);
      await log("Supervisor", `${final ? "final check" : `check ${number}`}: ${news.length > 0 ? news.join("; ") : "nothing new"}; ` +
        `${plan.waiting.length} waiting for approval; main gate ${mainGate.status}`, {
        check: number, queued, skipped: skipped.map(({ name }) => name), waiting: plan.waiting.length, mainGate: mainGate.status
      });
      for (const { name, reason } of skipped) await log("Supervisor", `skipped \`${name}\`: ${reason}`, { flag: name });
      if (gateBlocked) {
        await log("SonarQube", `the gate on main failed${mainGate.metrics?.length ? ` (${mainGate.metrics.join(", ")})` : ""}; no new flags start until it passes`, {
          mainGate: "failed"
        });
        // Posted when the gate turns red, not on every check while it stays red.
        if (!gateWasBlocked) {
          await notify(`🚦 The SonarQube gate on main is failing${mainGate.metrics?.length ? ` (${mainGate.metrics.join(", ")})` : ""}. ` +
            "No new flags start until it passes.");
        }
      }
      if (!final && !gateBlocked) await planJanitor(at);
    }

    // The SonarQube janitor works only while no flag is due, queued or running, and no janitor job is waiting.
    async function planJanitor(at) {
      if (typeof deps.readMainIssues !== "function" || isActive(state.flags) || isActive(state.jobs)) return;
      let issues;
      try {
        issues = await deps.readMainIssues();
      } catch (error) {
        await log("Supervisor", `SonarQube janitor could not read the open issues on main: ${error.message}`, { error: true });
        return;
      }
      const { queue } = planJanitorJobs(issues, state.jobs);
      if (queue.length === 0) return;
      for (const { name, file, issues: fileIssues, attempt } of queue) {
        const previous = state.jobs[name];
        const earlierAttempts = previous
          ? [...(previous.earlierAttempts ?? []), { attempt: previous.attempts ?? 1, state: previous.state, finishedAt: previous.finishedAt, result: previous.result }]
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

    async function runFlag(name, { resume }) {
      const entry = state.flags[name];
      entry.state = "running";
      entry.startedAt ??= iso(clock());
      await save();
      if (!resume) await log("Supervisor", `starting \`${name}\` (keep ${kept(entry.keep)})`, { flag: name });
      let outcome;
      try {
        outcome = await runFlagWorkflow({ directory: flagDir(name), flag: name, keep: entry.keep, model, deps, resume, log });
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
        `${entry.result?.error ? `: ${entry.result.error}` : ""}`, { flag: name, outcome: entry.state, sha: sha ?? null });
      await report();
      if (entry.state === "merged") {
        await notify(`✅ \`${name}\` merged into main: ${commitLink(entry.result)}`);
      } else if (entry.state === "blocked" || entry.state === "failed") {
        await notify(`⚠️ \`${name}\` ${entry.state}: ${needsHumanReason({ name, ...entry })}.`);
      }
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
          job: name, file: entry.file, issues: entry.issues, model, deps, resume, log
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
        `${entry.result?.error ? `: ${entry.result.error}` : ""}`, { job: name, outcome: entry.state, sha: sha ?? null });
      await report();
      if (entry.state === "merged") {
        await notify(`🧹 SonarQube janitor merged \`${name}\` (${plural(entry.result.fixedIssues?.length ?? 0, "issue")} fixed in ` +
          `\`${entry.file}\`): ${commitLink(entry.result)}`);
      } else if (entry.state === "blocked" || entry.state === "failed") {
        await notify(`⚠️ SonarQube janitor \`${name}\` ${entry.state}: ${needsHumanReason({ name, ...entry })}.`);
      }
    }

    if (resumeFlag) await runFlag(resumeFlag, { resume: true });
    if (resumeJob) await runJob(resumeJob, { resume: true });

    let lastCheck = -Infinity;
    for (;;) {
      if (clock() >= endMs) break;
      if (clock() - lastCheck >= intervalMs) {
        lastCheck = clock();
        await check();
      }
      if (clock() >= endMs) break;
      // Flags always go before janitor jobs.
      const nextFlag = Object.entries(state.flags).find(([, entry]) => entry.state === "queued")?.[0];
      const nextJob = nextFlag ? null : Object.entries(state.jobs).find(([, entry]) => entry.state === "queued")?.[0];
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
    await save();
    const flags = Object.values(state.flags);
    const count = (name) => flags.filter((entry) => entry.state === name).length;
    await log("Supervisor", `shift over: ${count("merged")} merged, ${count("blocked")} blocked, ${count("failed")} failed, ` +
      `${count("skipped")} skipped, ${flags.filter((entry) => !finishedStates.has(entry.state)).length} not started; ` +
      `${janitorCounts(state.jobs) ? `${janitorCounts(state.jobs)}; ` : ""}` +
      `${state.checks.length} checks, ${state.restarts.length} restarts`);
    const morningReport = await report();
    await notify(`☀️ Night shift **${shiftId}** finished: ${count("merged")} merged, ${count("blocked")} blocked, ` +
      `${count("failed")} failed, ${count("skipped")} skipped.${janitorCounts(state.jobs) ? ` ${janitorCounts(state.jobs)}.` : ""} Morning report below.`);
    if (morningReport) await notify(markdownForDiscord(morningReport));
    return state;
  } finally {
    await releaseLock(lock.path);
  }
}
