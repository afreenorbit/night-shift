// Pieces shared by the crew's Omega workflows (flag retirement and the SonarQube janitor): Tirion rounds with
// local checks, the worktree, pushing, the pull request with its GitHub Actions runs and SonarQube gate, the
// merge, and running a checkpointed workflow that saves its result once.
import { access, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OmegaRuntime, ProviderRegistry } from "@future-agi/omega-core";
import { runCheckpointed } from "./run-checkpointed.mjs";
import { CONFIG, testCommandText } from "./crew-config.mjs";

/** How long the crew waits for SonarQube to analyse a pull request. */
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
      summary: result.summary ?? null, restarted: Boolean(result.restarted), durationMs: result.durationMs ?? Date.now() - started,
      denials: Array.isArray(result.denials) ? result.denials : [], answer: typeof result.answer === "string" ? result.answer : ""
    };
  } catch (error) {
    return {
      status: "error", exitCode: null, sessionId: null, summary: error?.message ?? String(error),
      restarted: false, durationMs: Date.now() - started, denials: [], answer: ""
    };
  }
}

// Tirion's tools that change files; a denied search or command is not a refused edit.
const editTools = /patch|write_file|edit|create_file|delete_file|replace|move_file|rename/i;

/** `text` without its trailing full stops (none, one, several, or all of it). Plain scanning: no regular expression to backtrack. */
function withoutStop(text) {
  let end = text.length;
  while (end > 0 && text[end - 1] === ".") end -= 1;
  return text.slice(0, end);
}

/**
 * Why Tirion made no change, from the build's rounds, or null. Only a build in which no round changed a file (and
 * nothing else was wrong) is a decline. Records from before `denials` and `answer` existed have neither, so they
 * give null. Tirion's text is untrusted: it goes through `oneLine`.
 */
export function declinedReason(history) {
  const rounds = Array.isArray(history) ? history : [];
  if (rounds.length === 0) return null;
  // With nothing changed, "flag ... still appears" can only follow from it, so "no files changed" is the test.
  const nothingChanged = rounds.every((round) => (round.scope?.changedFiles ?? []).length === 0
    && (round.scope?.problems ?? []).includes("no files changed") && round.tests?.ok !== false);
  if (!nothingChanged) return null;
  const parts = [];
  const denial = rounds.flatMap((round) => round.tirion?.denials ?? [])
    .find((entry) => editTools.test(String(entry?.tool ?? "")) && String(entry?.reason ?? "").trim());
  if (denial) parts.push(`Tirion's permission rules denied the edit: ${withoutStop(oneLine(denial.reason, 300))}`);
  const answer = rounds.map((round) => String(round.tirion?.answer ?? "").trim()).filter(Boolean).at(-1);
  if (answer) {
    const line = oneLine(answer.split(/\r?\n\s*\r?\n/)[0], 300);
    if (line) parts.push(`Tirion explained: ${line.endsWith("…") ? line : withoutStop(line)}`);
  }
  return parts.length > 0 ? parts.join(". ") : null;
}

/** Runs `checkScope()` and then the repository's whole test suite (`npm test`, or `commands.test`) in `dir`, and combines them. */
export async function localChecks(deps, { dir, checkScope }) {
  const scope = await checkScope();
  const tests = await deps.runTests({ dir });
  const problems = [...(scope.problems ?? [])];
  const failures = problems.map((problem) => `scope check: ${problem}`);
  if (!tests.ok) {
    const command = testCommandText();
    problems.push(`the repository tests (${command}) failed`);
    failures.push(`${command} failed:\n${tests.output ?? ""}`);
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
  const declined = declinedReason(history);
  return json({
    status: "failed", rounds: 2, tirionSessions, problems, changedFiles, history, ...(declined ? { declined } : {}),
    durationMs: Date.now() - started
  });
}

/**
 * Opens (or reopens) the worktree for branch `night-shift/<name>`. With `fresh`, a worktree a previous
 * attempt left behind is removed first, so the attempt starts from main.
 */
export async function openWorkspaceStep(deps, { dir, name, fresh = false }) {
  const started = Date.now();
  if (fresh && await exists(dir)) await deps.closeWorkspace({ dir });
  const opened = await deps.openWorkspace({ dir, flag: name });
  return json({
    dir: opened.dir, branch: opened.branch, reused: Boolean(opened.reused), ...(opened.rebuilt ? { rebuilt: true } : {}),
    durationMs: Date.now() - started
  });
}

/** Commits and pushes the branch; returns the pushed sha. */
export async function pushBranch({ deps, say, dir, name, branch, message, repairBase }) {
  const sha = await deps.commitAndPush({ dir, flag: name, message, repairBase });
  await say("Supervisor", `pushed ${branch} at ${shortSha(sha)}`, { sha });
  return sha;
}

/**
 * The first push of the publish step. After a restart inside the step the branch may already be pushed: then
 * `deps.resumePublished` (when the deps have it) has dropped an unfinished repair, and its commit and repair rounds
 * are taken instead of a new push. Returns `{ sha, repairs }`, or `{ error }` when that check itself failed.
 */
export async function firstPush({ deps, say, dir, name, branch, message }) {
  if (typeof deps.resumePublished === "function") {
    let resumed;
    try {
      resumed = await deps.resumePublished({ dir, flag: name });
    } catch (error) {
      const reason = `could not check whether ${branch} was already pushed: ${error?.message ?? error}`;
      await say("Supervisor", reason, { error: true });
      return { error: reason };
    }
    if (resumed?.published) {
      const repairs = resumed.repairs ?? 0;
      const discarded = resumed.discarded ?? [];
      await say("Supervisor", `restarted during publishing: ${branch} was already pushed at ${shortSha(resumed.sha)}, ` +
        `${plural(repairs, "repair round")} used` + (discarded.length > 0 ? `; dropped the unfinished repair in ${discarded.join(", ")}` : ""),
      { sha: resumed.sha, repairs, discarded });
      return { sha: resumed.sha, repairs };
    }
  }
  return { sha: await pushBranch({ deps, say, dir, name, branch, message }), repairs: 0 };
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

/** True when the GitHub Actions scan of the commit ran to its end, so SonarQube's verdict is that commit's. */
function scanFinished(ci) {
  return ci?.status === "passed" || Boolean(ci?.sonarGateOnly);
}

/** How long the crew still waits for GitHub Actions once SonarQube has analysed the pull request. */
export const CI_AFTER_ANALYSIS_MS = 5 * 60_000;

function within(promise, ms, onTimeout) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(onTimeout()), ms);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** The pull request's description: the Scout's brief, what Tirion changed and in which session. */
export function pullRequestBody({ brief, build }) {
  const summary = build?.history?.at(-1)?.tirion?.summary;
  const files = build?.changedFiles ?? [];
  const sessions = build?.tirionSessions ?? [];
  return [
    "## Scout brief", "", String(brief ?? "").trim().slice(0, 3000) || "(no brief)", "",
    "## What Tirion changed", "",
    ...files.map((file) => `- \`${file}\``),
    ...(summary ? ["", oneLine(summary, 1000)] : []), "",
    `Tirion session: ${sessions.join(", ") || "no session id"}`, "",
    "Opened by the Night Shift crew"
  ].join("\n");
}

async function openPullRequest({ deps, say, branch, sha, title, body }) {
  let found;
  try {
    found = await deps.findOrOpenPullRequest({ head: branch, base: "main", title, body });
  } catch (error) {
    const reason = `could not open the pull request for ${branch}: ${error?.message ?? error}`;
    await say("Supervisor", reason, { error: true, sha });
    return { pr: null, error: reason };
  }
  const pr = { number: found.number, url: found.html_url };
  await say("Supervisor", `pull request #${pr.number} for ${branch}: ${pr.url}`, { sha, prNumber: pr.number, prUrl: pr.url });
  return { pr, error: null };
}

/**
 * Opens (or reuses) the pull request of `branch`, then waits (up to 25 minutes) for SonarQube to analyse `sha`
 * in it and, at the same time, for the GitHub Actions runs of that commit. When GitHub Actions fails first, the
 * SonarQube wait stops: no analysis will come. Once SonarQube has analysed the pull request, the CI result is
 * awaited a little longer; when SonarQube does not say which commit it analysed, CI is awaited to its end and
 * the gate counts only if the scan of `sha` finished. Returns `{ pr, analysis, gate, ci, error }`; `gate` is
 * null when there is no verdict for `sha`.
 */
export async function awaitPullRequestGate({ deps, say, branch, sha, title, body }) {
  const { pr, error } = await openPullRequest({ deps, say, branch, sha, title, body });
  if (!pr) return { pr, analysis: { status: "cancelled", attempts: null }, gate: null, ci: null, error };
  const data = { sha, prNumber: pr.number, prUrl: pr.url };
  const where = `${branch} at ${shortSha(sha)} in PR #${pr.number}`;

  await say("SonarQube", `waiting for the analysis of ${where} (up to 25 min)`, data);
  const stop = new AbortController();
  const sonar = deps.waitForPullRequestAnalysis({ pullRequestNumber: pr.number, revision: sha, timeoutMs: SONAR_WAIT_MS, signal: stop.signal });
  const checks = Promise.resolve()
    .then(() => deps.waitForBranchChecks({ branch, sha, timeoutMs: SONAR_WAIT_MS, signal: stop.signal }))
    .catch((failure) => ({ status: "error", failedJobs: [], url: null, reason: failure?.message ?? String(failure) }));

  let ci;
  let result;
  const first = await Promise.race([sonar.then((value) => ({ sonar: value })), checks.then((value) => ({ ci: value }))]);
  if (first.ci) {
    ci = ciRecord(first.ci);
    if (ciBroke(ci)) {
      stop.abort();
      await sonar.catch(() => null);
      await say("Checks", ciFailureLine(ci, branch, sha), { ok: false, ci: ci.status, failedJobs: ci.failedJobs, url: ci.url, sha });
      await say("SonarQube", `stopped waiting for the analysis of ${where}: GitHub Actions failed`, { ciFailed: true, ...data });
      return { pr, analysis: { status: "cancelled", attempts: null }, gate: null, ci };
    }
    result = await sonar;
  } else {
    result = first.sonar;
    const unverified = result.revisionVerified === false;
    const late = result.status === "analysed" && !unverified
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

  const analysis = { status: result.status, attempts: result.attempts ?? null };
  if (result.status !== "analysed") {
    if (!ciBroke(ci)) await say("SonarQube", `no analysis of ${where} within 25 minutes`, { timedOut: true, ...data });
    return { pr, analysis, gate: null, ci };
  }
  if (result.revisionVerified === false && !scanFinished(ci)) {
    const reason = `could not tell whether SonarQube had analysed ${shortSha(sha)}: GitHub Actions did not finish its scan`;
    if (!ciBroke(ci)) await say("SonarQube", `no analysis of ${where}: ${reason}`, { timedOut: true, ...data });
    return { pr, analysis: { ...analysis, status: "unverified" }, gate: null, ci, error: reason };
  }
  const gate = await deps.readPullRequestGate({ pullRequestNumber: pr.number });
  return { pr, analysis, gate, ci };
}

/**
 * What Tirion gets after GitHub Actions failed: the failed jobs and steps, and the output of a fresh test run
 * (`npm test`, or `commands.test`) in the worktree (or a note that it passed locally).
 */
export async function ciFailures(deps, { dir, ci, branch, sha }) {
  const command = testCommandText();
  const { root } = CONFIG.app;
  const notOnly = root === "." ? "." : `, not only the ${root} tests.`;
  const failures = [
    `${ciFailureLine(ci, branch, sha)}.${ci.url ? ` Run: ${ci.url}` : ""}\n` +
    `The repository's whole test suite (${command}) must pass${notOnly}`
  ];
  let tests;
  try {
    tests = await deps.runTests({ dir });
  } catch (error) {
    tests = { ok: false, output: error?.message ?? String(error) };
  }
  failures.push(tests.ok
    ? `${command} passes in the worktree, so the failure is in what GitHub Actions runs differently:\n${tail(tests.output)}`
    : `${command} in the worktree failed:\n${tail(tests.output)}`);
  return { failures, tests: { ok: Boolean(tests.ok), output: tail(tests.output) } };
}

/** Why a change was not merged, from its publish result. */
export function heldReason(publish) {
  if (!publish || publish.status === "skipped") return "the change never passed the local checks, so it was not published";
  if (publish.status === "timed_out") return publish.reason ?? "SonarQube did not analyse the pull request within 25 minutes";
  if (publish.status === "failed") return publish.reason ?? (ciBroke(publish.ci) ? "GitHub Actions failed on the branch" : "the SonarQube pull request gate did not pass");
  return `publishing ended ${publish.status}`;
}

/**
 * True when the pull request was already merged at `sha`, or at the head this crew pushed from its worktree
 * when it brought the branch up to date (a kill can cut the step off right after the merge).
 */
async function mergedAlready(deps, { number, sha, dir }) {
  try {
    const current = await deps.getPullRequest({ number });
    if (!current?.merged) return null;
    if (current.headSha === sha) return current;
    const local = dir && deps.worktreeHead ? await deps.worktreeHead({ dir }).catch(() => null) : null;
    return local && current.headSha === local ? current : null;
  } catch {
    return null;
  }
}

/**
 * The only step that writes to main, by merging the pull request: only on a recorded passed publish, with
 * GitHub Actions passed, whose SonarQube gate and issues still read passed now; otherwise the change is held,
 * the pull request stays open and gets the reason as a comment.
 */
/**
 * Brings the branch up to date with main when main moved since the checks ran: merges main in (in the worktree),
 * runs the local checks and the behaviour guard again, pushes, and waits for GitHub Actions and the SonarQube
 * gate on the new head. Any missing, failed or unreadable result is a reason not to merge. Returns
 * `{ ok, sha, record }` or `{ ok: false, reason, record }`.
 */
async function refreshAndRecheck(deps, { published, pr, dir, say, checkScope, behindBy, mainSha }) {
  const record = { from: published.sha, behindBy, mainSha };
  const branch = published.branch;
  await say("Merger", `main moved ${plural(behindBy, "commit")} since the checks ran on ${shortSha(published.sha)}: ` +
    `merging main (${shortSha(mainSha)}) into ${branch} and checking it again`, { stale: true, behindBy, sha: published.sha });
  const merged = await deps.refreshBranch({ dir, sha: published.sha, branch, push: false });
  if (!merged.ok) return { ok: false, reason: `main moved since the checks ran, and ${merged.reason}`, record };
  const local = await localChecks(deps, { dir, checkScope });
  record.localChecks = { ok: local.ok, problems: local.problems ?? [] };
  if (!local.ok) return { ok: false, reason: `on top of the latest main the local checks fail: ${local.problems.join("; ")}`, record };
  const pushed = await deps.refreshBranch({ dir, sha: published.sha, branch, push: true });
  if (!pushed.ok) return { ok: false, reason: `could not push the updated branch: ${pushed.reason}`, record };
  record.to = pushed.sha;
  const verdict = await awaitPullRequestGate({ deps, say, branch, sha: pushed.sha, title: published.title, body: "" });
  record.ci = verdict.ci?.status ?? null;
  record.gate = verdict.gate?.status ?? null;
  if (verdict.pr?.number !== pr.number) return { ok: false, reason: `the updated branch is not in pull request #${pr.number}`, record };
  if (verdict.ci?.status !== "passed") return { ok: false, reason: `GitHub Actions did not pass on the updated branch (${verdict.ci?.status ?? "no result"})`, record };
  if (!verdict.gate) return { ok: false, reason: verdict.error ?? `no SonarQube verdict for the updated branch at ${shortSha(pushed.sha)}`, record };
  if (verdict.gate.status !== "passed") return { ok: false, reason: `the SonarQube gate on the updated branch is ${verdict.gate.status}`, record };
  const issues = await deps.readPullRequestIssues({ pullRequestNumber: pr.number });
  record.issues = issues.length;
  if (issues.length > 0) return { ok: false, reason: `the updated branch has ${plural(issues.length, "open SonarQube issue")}`, record };
  await say("Merger", `the updated branch passed again at ${shortSha(pushed.sha)}: GitHub Actions passed, gate passed, 0 open issues`,
    { ok: true, sha: pushed.sha, prNumber: pr.number });
  return { ok: true, sha: pushed.sha, record };
}

export async function mergeStep(deps, { publish: published, dir = null, say = async () => {}, checkScope = null }) {
  const started = Date.now();
  const pr = published?.pr ?? null;
  const done = (status, extra) => json({
    status, prNumber: pr?.number ?? null, prUrl: pr?.url ?? null, ...extra, durationMs: Date.now() - started
  });
  const hold = async (reason, extra = {}) => {
    let commentError;
    if (pr) {
      try {
        await deps.commentOnPullRequest({ number: pr.number, body: `The Night Shift crew held this pull request: ${reason}.` });
      } catch (error) {
        commentError = error?.message ?? String(error);
      }
    }
    return done("held", { reason, ...extra, commentError });
  };

  if (published?.status !== "passed" || !pr) return hold(heldReason(published));
  if (published.ci?.status !== "passed") return hold(`GitHub Actions did not pass on the pull request (${published.ci?.status ?? "no result"})`);
  if (published.gate?.status !== "passed") return hold(`the SonarQube pull request gate is ${published.gate?.status ?? "unknown"}`);

  const finish = async (sha, extra) => {
    let localMainError;
    try {
      const local = await deps.updateLocalMain();
      if (local?.updated === false) localMainError = local.reason;
    } catch (error) {
      localMainError = error?.message ?? String(error);
    }
    return done("merged", { sha, ...extra, localMainError });
  };

  const earlier = await mergedAlready(deps, { number: pr.number, sha: published.sha, dir });
  if (earlier) return finish(earlier.mergeCommitSha, {});

  const recheck = await deps.readPullRequestGate({ pullRequestNumber: pr.number });
  if (recheck.status !== "passed") return hold(`the SonarQube pull request gate reads ${recheck.status} at merge time`, { gateRecheck: recheck.status });
  let openIssues;
  try {
    openIssues = await deps.readPullRequestIssues({ pullRequestNumber: pr.number });
  } catch (error) {
    return hold(`could not re-read the SonarQube issues at merge time: ${error?.message ?? error}`, { gateRecheck: "unknown" });
  }
  if (openIssues.length > 0) {
    return hold(`the pull request has ${plural(openIssues.length, "open SonarQube issue")} at merge time`, { gateRecheck: "failed" });
  }

  // Conservative review and a fresh base, only where the worktree is known (the crew always passes it).
  let sha = published.sha;
  const guards = {};
  if (dir && deps.assessRisk) {
    let risk;
    try {
      risk = await deps.assessRisk({ dir, sha });
    } catch (error) {
      return hold(`could not size the change for review: ${error?.message ?? error}`, { gateRecheck: recheck.status, review: "unknown" });
    }
    guards.risk = { files: risk.files, lines: risk.lines, reasons: risk.reasons };
    if (risk.needsReview) {
      return hold(`it needs a human review: ${risk.reasons.join("; ")}`, { gateRecheck: recheck.status, needsReview: true, ...guards });
    }
  }
  if (dir && deps.baseFreshness && CONFIG.merge.requireUpToDateWithMain) {
    const freshness = async (at) => {
      try {
        return await deps.baseFreshness({ dir, sha: at });
      } catch (error) {
        return { error: error?.message ?? String(error) };
      }
    };
    let fresh = await freshness(sha);
    if (fresh.error) return hold(`could not tell whether the checks ran on the latest main: ${fresh.error}`, { gateRecheck: recheck.status, stale: "unknown", ...guards });
    guards.base = { behindBy: fresh.behindBy, mainSha: fresh.mainSha };
    if (fresh.behindBy > 0) {
      if (CONFIG.merge.maxRefreshes < 1 || !deps.refreshBranch || !checkScope) {
        return hold(`main moved ${plural(fresh.behindBy, "commit")} since the checks ran`, { gateRecheck: recheck.status, stale: true, ...guards });
      }
      let refreshed;
      try {
        refreshed = await refreshAndRecheck(deps, { published, pr, dir, say, checkScope, behindBy: fresh.behindBy, mainSha: fresh.mainSha });
      } catch (error) {
        refreshed = { ok: false, reason: `bringing the branch up to date failed: ${error?.message ?? error}`, record: null };
      }
      guards.refresh = refreshed.record;
      if (!refreshed.ok) return hold(refreshed.reason, { gateRecheck: recheck.status, stale: true, ...guards });
      sha = refreshed.sha;
      fresh = await freshness(sha);
      if (fresh.error || fresh.behindBy > 0) {
        return hold(fresh.error ? `could not tell whether the checks ran on the latest main: ${fresh.error}` : "main moved again while the updated branch was being checked",
          { gateRecheck: recheck.status, stale: true, ...guards });
      }
    }
  }

  const title = `${published.title} (#${pr.number})`;
  const sessions = published.sessions?.join(", ") || "no session id";
  let merged;
  try {
    merged = await deps.mergePullRequest({
      number: pr.number, sha, method: "squash", title,
      message: `Tirion session: ${sessions}\nMerged by the Night Shift crew: ${pr.url}`
    });
  } catch (error) {
    // The answer can be lost although GitHub merged.
    const landed = await mergedAlready(deps, { number: pr.number, sha, dir });
    if (landed) return finish(landed.mergeCommitSha, { gateRecheck: recheck.status, ...guards });
    const moved = error?.status === 409 ? " (the branch moved since it was checked)" : "";
    return hold(`GitHub refused to merge the pull request: ${error?.message ?? error}${moved}`, { gateRecheck: recheck.status, refused: true, ...guards });
  }
  if (!merged.merged) {
    return hold(`GitHub did not merge the pull request: ${merged.message ?? "no reason given"}`, { gateRecheck: recheck.status, refused: true, ...guards });
  }
  return finish(merged.sha, { gateRecheck: recheck.status, mergedHead: sha, ...guards });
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

/** " (PR #3: https://github.com/o/r/pull/3)" for a log line, or nothing without a pull request. */
export function prNote(number, url) {
  return number ? ` (PR #${number}: ${url})` : "";
}

/** The shift-log line for the steps both workflows share; `name` is the backticked flag or job name. */
export function commonStepSummary(step, content, name) {
  switch (step) {
    case "scout":
    case "gatekeeper":
    case "reviewer":
      return oneLine(content);
    case "workspace":
      if (content?.rebuilt) return `rebuilt the half-made worktree on ${content?.branch}: the last run stopped while git was creating it`;
      return `${content?.reused ? "reopened" : "opened"} worktree on ${content?.branch}`;
    case "merge": {
      const pr = prNote(content?.prNumber, content?.prUrl);
      if (content?.status === "merged") return `merged ${name} into main as ${shortSha(content.sha)}${pr}`;
      if (content?.status === "held") return `held ${name}: ${content.reason}${pr}`;
      return `merge of ${name} failed: ${content?.reason ?? "unknown reason"}${pr}`;
    }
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
