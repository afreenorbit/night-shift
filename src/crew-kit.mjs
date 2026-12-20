// Pieces shared by the crew's Omega workflows (flag retirement and the SonarQube janitor): Tirion rounds with
// local checks, the worktree, pushing and waiting for the SonarQube branch gate, the merge, and running a
// checkpointed workflow that saves its result once.
import { access, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OmegaRuntime, ProviderRegistry } from "@future-agi/omega-core";
import { runCheckpointed } from "./run-checkpointed.mjs";

/** How long the crew waits for SonarQube to analyse a pushed branch. */
export const SONAR_WAIT_MS = 25 * 60_000;
/** The workflows' working steps, in order (the input and output steps are left out). */
export const CREW_STEPS = ["scan", "scout", "workspace", "build", "publish", "gatekeeper", "merge", "reviewer", "result"];
/** Who the shift log credits for each step. */
export const STEP_ROLES = {
  scan: "Scout", scout: "Scout", workspace: "Supervisor", build: "Tirion", publish: "SonarQube",
  gatekeeper: "Gatekeeper", merge: "Merger", reviewer: "Reviewer", result: "Supervisor"
};

const testOutputLimit = 1500;

export function json(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}

export function tail(text, limit = testOutputLimit) {
  const value = String(text ?? "");
  return value.length > limit ? `...${value.slice(-limit)}` : value;
}

export function shortSha(sha) {
  return typeof sha === "string" && sha ? sha.slice(0, 7) : "no sha";
}

export function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function oneLine(text, limit = 400) {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

export async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function writeJsonAtomic(path, value) {
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, path);
}

/** A `say(role, message, data)` that adds `tags` to every line and never throws: logging must never stop the crew. */
export function crewSay(log, tags) {
  return async (role, message, data = {}) => {
    if (!log) return;
    try {
      await log(role, message, { ...tags, ...data });
    } catch {
      // Logging must never stop the crew.
    }
  };
}

/** One Tirion run. A run that throws is recorded as status "error" instead of failing the step. */
export async function tirionRound(deps, { dir, task, storePath }) {
  const started = Date.now();
  try {
    const result = await deps.runTirion({ dir, task, storePath });
    return {
      status: result.status, exitCode: result.exitCode ?? null, sessionId: result.sessionId ?? null,
      summary: result.summary ?? null, restarted: Boolean(result.restarted), durationMs: result.durationMs ?? Date.now() - started
    };
  } catch (error) {
    return {
      status: "error", exitCode: null, sessionId: null, summary: error?.message ?? String(error),
      restarted: false, durationMs: Date.now() - started
    };
  }
}

/** Runs `checkScope()` and then the sample-app tests in `dir`, and combines them. */
export async function localChecks(deps, { dir, checkScope }) {
  const scope = await checkScope();
  const tests = await deps.runTests({ dir });
  const problems = [...(scope.problems ?? [])];
  const failures = problems.map((problem) => `scope check: ${problem}`);
  if (!tests.ok) {
    problems.push("sample-app tests failed");
    failures.push(`node --test sample-app/test/*.test.mjs failed:\n${tests.output ?? ""}`);
  }
  return {
    ok: Boolean(scope.ok && tests.ok),
    changedFiles: scope.changedFiles ?? [],
    problems,
    failures,
    scope: { ok: Boolean(scope.ok), problems: scope.problems ?? [], changedFiles: scope.changedFiles ?? [] },
    tests: { ok: Boolean(tests.ok), output: tests.ok ? null : tail(tests.output) }
  };
}

/**
 * Up to two Tirion rounds, each followed by the local checks; the second round gets the first one's failures.
 * `makeTask(failures)` writes the task, `report(label, tirion, checks)` logs a round.
 */
export async function buildRounds({ deps, dir, storePath, makeTask, checkScope, report, onRetry }) {
  const started = Date.now();
  const history = [];
  const tirionSessions = [];
  let failures = [];
  let problems = [];
  let changedFiles = [];
  for (let round = 1; round <= 2; round += 1) {
    const tirion = await tirionRound(deps, { dir, task: makeTask(failures), storePath });
    if (tirion.sessionId) tirionSessions.push(tirion.sessionId);
    const checks = await localChecks(deps, { dir, checkScope });
    changedFiles = checks.changedFiles;
    history.push({ round, tirion, scope: checks.scope, tests: checks.tests });
    await report(`round ${round}`, tirion, checks);
    if (checks.ok) {
      return json({ status: "ready", rounds: round, tirionSessions, problems: [], changedFiles, history, durationMs: Date.now() - started });
    }
    problems = checks.problems;
    failures = checks.failures;
    if (round === 1) await onRetry?.();
  }
  return json({ status: "failed", rounds: 2, tirionSessions, problems, changedFiles, history, durationMs: Date.now() - started });
}

/**
 * Opens (or reopens) the worktree for branch `night-shift/<name>`. With `fresh`, a worktree a previous
 * attempt left behind is removed first, so the attempt starts from main.
 */
export async function openWorkspaceStep(deps, { dir, name, fresh = false }) {
  const started = Date.now();
  if (fresh && await exists(dir)) await deps.closeWorkspace({ dir });
  const opened = await deps.openWorkspace({ dir, flag: name });
  return json({ dir: opened.dir, branch: opened.branch, reused: Boolean(opened.reused), durationMs: Date.now() - started });
}

/** Commits and pushes the branch; returns the pushed sha. */
export async function pushBranch({ deps, say, dir, name, branch, message }) {
  const sha = await deps.commitAndPush({ dir, flag: name, message });
  await say("Supervisor", `pushed ${branch} at ${shortSha(sha)}`, { sha });
  return sha;
}

/**
 * Waits (up to 25 minutes) for SonarQube to analyse `sha` on `branch`, then reads the branch gate.
 * `gate` is null when no analysis arrived in time.
 */
export async function awaitBranchGate({ deps, say, branch, sha }) {
  await say("SonarQube", `waiting for the analysis of ${branch} at ${shortSha(sha)} (up to 25 min)`, { sha });
  const result = await deps.waitForBranchAnalysis({ branch, revision: sha, timeoutMs: SONAR_WAIT_MS });
  const analysis = { status: result.status, attempts: result.attempts ?? null };
  if (result.status !== "analysed") {
    await say("SonarQube", `no analysis of ${branch} at ${shortSha(sha)} within 25 minutes`, { timedOut: true });
    return { analysis, gate: null };
  }
  return { analysis, gate: await deps.readBranchGate({ branch }) };
}

/** Why a change was not merged, from its publish result. */
export function heldReason(publish) {
  if (!publish || publish.status === "skipped") return "the change never passed the local checks, so it was not published";
  if (publish.status === "timed_out") return "SonarQube did not analyse the branch within 25 minutes";
  if (publish.status === "failed") return publish.reason ?? "the SonarQube branch gate did not pass";
  return `publishing ended ${publish.status}`;
}

/**
 * The only step that writes to main: only on a recorded passed publish whose branch gate still reads
 * passed now; otherwise the change is held.
 */
export async function mergeStep(deps, { publish: published, dir }) {
  const started = Date.now();
  const hold = (reason, extra = {}) => json({ status: "held", reason, durationMs: Date.now() - started, ...extra });
  if (published?.status !== "passed") return hold(heldReason(published));
  if (published.gate?.status !== "passed") return hold(`the SonarQube branch gate is ${published.gate?.status ?? "unknown"}`);
  const recheck = await deps.readBranchGate({ branch: published.branch });
  if (recheck.status !== "passed") return hold(`the SonarQube branch gate reads ${recheck.status} at merge time`, { gateRecheck: recheck.status });
  const merged = await deps.mergeToMain({ dir });
  return json({
    status: merged.status === "merged" ? "merged" : "failed",
    sha: merged.sha ?? null, reason: merged.reason ?? null, attempts: merged.attempts ?? null,
    gateRecheck: recheck.status, durationMs: Date.now() - started
  });
}

/** merged, failed (no clean change or a failed merge) or blocked (held by SonarQube). */
export function outcomeOf(built, merged) {
  if (merged?.status === "merged") return "merged";
  if (built?.status !== "ready" || merged?.status === "failed") return "failed";
  return "blocked";
}

/** Removes the worktree of a merged change; a blocked or failed one is kept for a human to look at. */
export async function closeMergedWorkspace(deps, { outcome, dir }) {
  if (outcome !== "merged") return { workspaceClosed: false, closeError: null };
  try {
    await deps.closeWorkspace({ dir });
    return { workspaceClosed: true, closeError: null };
  } catch (error) {
    // A run cut off after the worktree was removed finds nothing left to remove.
    if (await exists(dir)) return { workspaceClosed: false, closeError: error?.message ?? String(error) };
    return { workspaceClosed: true, closeError: null };
  }
}

/** An agent without tools, and the step options that turn a model outage into a recorded note. */
export function crewAgents(model, agentRetry) {
  return {
    agent: (id, name, instructions) => ({ id, name, model: model.id, tools: [], instructions }),
    fallback: (text) => ({ retry: agentRetry, onError: () => ({ update: { content: text } }) })
  };
}

/** The shift-log line for the steps both workflows share; `name` is the backticked flag or job name. */
export function commonStepSummary(step, content, name) {
  switch (step) {
    case "scout":
    case "gatekeeper":
    case "reviewer":
      return oneLine(content);
    case "workspace":
      return `${content?.reused ? "reopened" : "opened"} worktree on ${content?.branch}`;
    case "merge":
      if (content?.status === "merged") return `merged ${name} into main as ${shortSha(content.sha)}`;
      if (content?.status === "held") return `held ${name}: ${content.reason}`;
      return `merge of ${name} failed: ${content?.reason ?? "unknown reason"}`;
    case "result":
      return `${name} finished: ${content?.outcome}`;
    default:
      return oneLine(typeof content === "string" ? content : JSON.stringify(content));
  }
}

/** Logs each finished step as a one-line summary under its role, and each failed step as a Supervisor line. */
export function stepLogger({ say, summary, subject }) {
  return async (event) => {
    const step = event.nodeId;
    if (event.kind === "workflow.step.finished" && STEP_ROLES[step]) {
      const content = event.output?.content;
      const durationMs = content?.durationMs ?? event.output?.metadata?.durationMs ?? null;
      await say(STEP_ROLES[step], summary(step, content), { step, durationMs });
    } else if (event.kind === "workflow.step.failed") {
      await say("Supervisor", `step ${step} of ${subject} failed: ${oneLine(event.error?.message ?? event.error, 300)}`, { step, error: true });
    }
  };
}

/** The saved outcome of a finished workflow in `directory`, or null. */
export function savedOutcome(directory) {
  return readJson(join(directory, "result.json"));
}

/**
 * Runs a crew workflow checkpointed in `directory` and saves its outcome as result.json once it succeeds.
 * `tags` (for example `{ flag }`) are added to the returned outcome.
 */
export async function runCrewWorkflow({ directory, workflow, tools, model, agents, input, resume, onEvent, tags }) {
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  const hasInput = resume && await readJson(join(directory, "input.json")) !== null;
  const run = await runCheckpointed({ directory, workflow, runtime, agents, input, resume: hasInput, onEvent });
  if (run.status !== "succeeded") {
    const failedStep = run.steps?.find((entry) => entry.status === "failed");
    return {
      status: "failed", ...tags,
      error: String(run.output?.error ?? failedStep?.error ?? `workflow ${run.status}`),
      step: failedStep?.nodeId ?? failedStep?.id ?? null
    };
  }
  const outcome = { status: "succeeded", ...tags, output: run.output };
  await writeJsonAtomic(join(directory, "result.json"), outcome);
  return outcome;
}
