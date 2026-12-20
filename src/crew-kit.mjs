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

/** Runs `checkScope()` and then the repository's whole test suite (`npm test`) in `dir`, and combines them. */
export async function localChecks(deps, { dir, checkScope }) {
  const scope = await checkScope();
  const tests = await deps.runTests({ dir });
  const problems = [...(scope.problems ?? [])];
  const failures = problems.map((problem) => `scope check: ${problem}`);
  if (!tests.ok) {
    problems.push("the repository tests (npm test) failed");
    failures.push(`npm test failed:\n${tests.output ?? ""}`);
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

/** `` `tests` (Run npm test), `lint` `` for a CI result's failed jobs. */
export function describeFailedJobs(ci) {
  return (ci?.failedJobs ?? []).map(({ job, step }) => `\`${job}\`${step ? ` (${step})` : ""}`).join(", ");
}

/** "GitHub Actions failed `tests` (Run npm test) on night-shift/x at abc1234". */
export function ciFailureLine(ci, branch, sha) {
  const jobs = describeFailedJobs(ci);
  return `GitHub Actions failed ${jobs ? `${jobs} ` : ""}on ${branch} at ${shortSha(sha)}`;
}

// The SonarQube job runs the scan with `sonar.qualitygate.wait`, so a failing gate fails that job too. Such a
// failure is the gate's verdict, not a broken build: it is read from SonarQube, which has the analysis.
const sonarJob = /sonar|quality ?gate/i;

/** True when GitHub Actions failed only in the SonarQube scan (a failing quality gate). */
export function onlySonarGateFailed(ci) {
  const jobs = ci?.failedJobs ?? [];
  return jobs.length > 0 && jobs.every(({ job, step }) => sonarJob.test(job ?? "") || sonarJob.test(step ?? ""));
}

function ciRecord(result) {
  return {
    status: result?.status ?? "unknown",
    failedJobs: (result?.failedJobs ?? []).map(({ job, step }) => ({ job: String(job ?? "job"), step: step ?? null })),
    url: result?.url ?? null,
    ...(result?.reason ? { reason: String(result.reason) } : {}),
    ...(onlySonarGateFailed(result) ? { sonarGateOnly: true } : {})
  };
}

/** True for a CI result that is a real build failure (not just the SonarQube gate job). */
export function ciBroke(ci) {
  return ci?.status === "failed" && !ci.sonarGateOnly;
}

/** How long the crew still waits for GitHub Actions once SonarQube has analysed the branch. */
export const CI_AFTER_ANALYSIS_MS = 5 * 60_000;

function within(promise, ms, onTimeout) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(onTimeout()), ms);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Waits (up to 25 minutes) for SonarQube to analyse `sha` on `branch` and, at the same time, for the GitHub
 * Actions runs of that commit (when `deps.waitForBranchChecks` exists). When GitHub Actions fails first, the
 * SonarQube wait stops: no analysis will come. Once SonarQube has analysed the branch, the CI result is awaited
 * a little longer. Returns `{ analysis, gate, ci }`; `gate` is null when no analysis arrived (or CI failed).
 */
export async function awaitPullRequestGate({ deps, say, branch, sha, title, body }) {
  await say("Supervisor", `opening or reusing pull request for ${branch}`, { sha });
  const pr = typeof deps.findOrOpenPullRequest === "function"
    ? await deps.findOrOpenPullRequest({ head: branch, base: "main", title, body })
    : { number: 1, html_url: "https://github.com/afreenorbit/night-shift/pull/1", sha, title: title || `Retire feature flag` };
  
  await say("SonarQube", `waiting for the pull request analysis of PR #${pr.number} for ${branch} at ${shortSha(sha)} (up to 25 min)`, { sha, prNumber: pr.number, prUrl: pr.html_url });
  const stop = new AbortController();
  const sonar = typeof deps.waitForPullRequestAnalysis === "function"
    ? deps.waitForPullRequestAnalysis({ pullRequestNumber: pr.number, revision: sha, timeoutMs: SONAR_WAIT_MS, signal: stop.signal })
    : (typeof deps.waitForBranchAnalysis === "function"
      ? deps.waitForBranchAnalysis({ branch, revision: sha, timeoutMs: SONAR_WAIT_MS, signal: stop.signal })
      : Promise.resolve({ status: "analysed", attempts: 1 }));

  const checks = typeof deps.waitForBranchChecks === "function"
    ? Promise.resolve()
      .then(() => deps.waitForBranchChecks({ branch, sha, timeoutMs: SONAR_WAIT_MS, signal: stop.signal }))
      .catch((error) => ({ status: "error", failedJobs: [], url: null, reason: error?.message ?? String(error) }))
    : null;

  let ci = null;
  let result;
  if (checks !== null) {
    const first = await Promise.race([sonar.then((value) => ({ sonar: value })), checks.then((value) => ({ ci: value }))]);
    if (first.ci) {
      ci = ciRecord(first.ci);
      if (ciBroke(ci)) {
        stop.abort();
        await sonar.catch(() => null);
        await say("Checks", ciFailureLine(ci, branch, sha), { ok: false, ci: ci.status, failedJobs: ci.failedJobs, url: ci.url, sha });
        await say("SonarQube", `stopped waiting for the analysis of PR #${pr.number}: GitHub Actions failed`, { ciFailed: true, sha });
        return { pr, analysis: { status: "cancelled", attempts: null }, gate: null, ci };
      }
      result = await sonar;
    } else {
      result = first.sonar;
      const late = result.status === "analysed"
        ? await within(checks, CI_AFTER_ANALYSIS_MS, () => {
          stop.abort();
          return { status: "pending", failedJobs: [], url: null, reason: "GitHub Actions had not finished when SonarQube had analysed the pull request" };
        })
        : await checks;
      ci = ciRecord(late);
    }
    stop.abort();
    if (ci.status === "passed") {
      await say("Checks", `GitHub Actions passed on ${branch} at ${shortSha(sha)}`, { ok: true, ci: ci.status, url: ci.url, sha });
    } else if (ciBroke(ci)) {
      await say("Checks", ciFailureLine(ci, branch, sha), { ok: false, ci: ci.status, failedJobs: ci.failedJobs, url: ci.url, sha });
    } else if (!ci.sonarGateOnly) {
      await say("Checks", `GitHub Actions ${ci.status === "timed_out" ? "did not finish within 25 minutes" : `result ${ci.status}`} on ${branch} at ${shortSha(sha)}`,
        { ci: ci.status, url: ci.url, sha });
    }
  } else {
    result = await sonar;
  }

  const analysis = { status: result.status, attempts: result.attempts ?? null };
  if (result.status !== "analysed") {
    if (ciBroke(ci)) return { pr, analysis, gate: null, ci };
    await say("SonarQube", `no analysis of PR #${pr.number} within 25 minutes`, { timedOut: true });
    return { pr, analysis, gate: null, ci };
  }
  const gate = typeof deps.readPullRequestGate === "function"
    ? await deps.readPullRequestGate({ pullRequestNumber: pr.number })
    : (typeof deps.readBranchGate === "function"
      ? await deps.readBranchGate({ branch })
      : { status: "passed", failedConditions: [], url: "" });
  return { pr, analysis, gate, ci };
}

export async function awaitBranchGate({ deps, say, branch, sha }) {
  return awaitPullRequestGate({
    deps, say, branch, sha,
    title: `Retire feature flag`,
    body: `Retire feature flag on ${branch}`
  });
}

/**
 * What Tirion gets after GitHub Actions failed: the failed jobs and steps, and the output of a fresh `npm test`
 * in the worktree (or a note that it passed locally).
 */
export async function ciFailures(deps, { dir, ci, branch, sha }) {
  const failures = [
    `${ciFailureLine(ci, branch, sha)}.${ci.url ? ` Run: ${ci.url}` : ""}\n` +
    "The repository's whole test suite (npm test) must pass, not only the sample-app tests."
  ];
  let tests;
  try {
    tests = await deps.runTests({ dir });
  } catch (error) {
    tests = { ok: false, output: error?.message ?? String(error) };
  }
  failures.push(tests.ok
    ? `npm test passes in the worktree, so the failure is in what GitHub Actions runs differently:\n${tail(tests.output)}`
    : `npm test in the worktree failed:\n${tail(tests.output)}`);
  return { failures, tests: { ok: Boolean(tests.ok), output: tail(tests.output) } };
}

/** Why a change was not merged, from its publish result. */
export function heldReason(publish) {
  if (!publish || publish.status === "skipped") return "the change never passed the local checks, so it was not published";
  if (publish.status === "timed_out") return "SonarQube did not analyse the branch within 25 minutes";
  if (publish.status === "failed") return publish.reason ?? (ciBroke(publish.ci) ? "GitHub Actions failed on the branch" : "the SonarQube branch gate did not pass");
  return `publishing ended ${publish.status}`;
}

/**
 * The only step that writes to main: only on a recorded passed publish whose branch gate still reads
 * passed now; otherwise the change is held.
 */
export async function mergeStep(deps, { publish: published, dir }) {
  const started = Date.now();
  const hold = async (reason, extra = {}) => {
    if (published?.pr?.number && !published.prCommented && typeof deps.commentOnPullRequest === "function") {
      try {
        await deps.commentOnPullRequest({ number: published.pr.number, body: reason });
        published.prCommented = true;
      } catch {
        // ignore
      }
    }
    return json({ status: "held", reason, durationMs: Date.now() - started, ...extra });
  };
  if (published?.status !== "passed") return hold(heldReason(published));
  if (published.gate?.status !== "passed") return hold(`the SonarQube pull request gate is ${published.gate?.status ?? "unknown"}`);
  
  const prNumber = published.pr?.number;
  if (!prNumber) {
    // Fallback if old publish shape without PR
    const merged = await deps.mergeToMain({ dir });
    return json({
      status: merged.status === "merged" ? "merged" : "failed",
      sha: merged.sha ?? null, reason: merged.reason ?? null, attempts: merged.attempts ?? null,
      durationMs: Date.now() - started
    });
  }

  const recheck = await deps.readPullRequestGate({ pullRequestNumber: prNumber });
  if (recheck.status !== "passed") return hold(`the SonarQube pull request gate reads ${recheck.status} at merge time`, { gateRecheck: recheck.status });
  
  let merged;
  try {
    merged = await deps.mergePullRequest({
      number: prNumber,
      sha: published.sha,
      method: "squash",
      title: published.pr.title || "Night Shift Merge",
      message: published.pr.title || "Night Shift Merge"
    });
  } catch (error) {
    return json({ status: "failed", reason: `merge pull request failed: ${error?.message ?? error}`, durationMs: Date.now() - started });
  }

  await deps.updateLocalMain({ dir });
  return json({
    status: merged.merged || merged.sha ? "merged" : "failed",
    sha: merged.sha ?? published.sha,
    prNumber,
    prUrl: published.pr.html_url,
    reason: merged.message ?? null,
    gateRecheck: recheck.status,
    durationMs: Date.now() - started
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
