import { access, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  agentStep, defineWorkflow, inputStep, OmegaRuntime, outputStep,
  ProviderRegistry, tool, ToolRegistry, toolStep
} from "@future-agi/omega-core";
import { branchFor } from "./git-workspace.mjs";
import { runCheckpointed } from "./run-checkpointed.mjs";
import { cleanupPrompt as defaultCleanupPrompt } from "./tirion-worker.mjs";

/** How long the crew waits for SonarQube to analyse a pushed branch. */
export const SONAR_WAIT_MS = 25 * 60_000;
/** Rounds in which Tirion fixes what SonarQube reported before the flag is blocked. */
export const MAX_SONAR_FIX_ROUNDS = 2;
/** The workflow's working steps, in order (the input and output steps are left out). */
export const FLAG_STEPS = ["scan", "scout", "workspace", "build", "publish", "gatekeeper", "merge", "reviewer", "result"];
/** Who the shift log credits for each step. */
export const STEP_ROLES = {
  scan: "Scout", scout: "Scout", workspace: "Supervisor", build: "Tirion", publish: "SonarQube",
  gatekeeper: "Gatekeeper", merge: "Merger", reviewer: "Reviewer", result: "Supervisor"
};

const testOutputLimit = 1500;

function json(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}

function tail(text, limit = testOutputLimit) {
  const value = String(text ?? "");
  return value.length > limit ? `...${value.slice(-limit)}` : value;
}

export function shortSha(sha) {
  return typeof sha === "string" && sha ? sha.slice(0, 7) : "no sha";
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function oneLine(text, limit = 400) {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function writeJsonAtomic(path, value) {
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, path);
}

const scoutInstructions = [
  "You are the Scout of a night crew that retires feature flags in the sample-app/ storefront.",
  "From the flag, the value it is retired with and the git grep hits, write a short brief for Tirion, the coding agent:",
  "which files mention the flag; for each check, which branch survives (say so plainly for a negated check such as !isEnabled(...));",
  "and which tests exist only for the legacy behaviour. Facts only, taken from the hits; no code, no guesses, at most 12 lines."
].join(" ");

const gatekeeperInstructions = [
  "You are the Gatekeeper. You get the SonarQube Cloud quality gate and the open issues for a branch that removes one feature flag.",
  "In at most two sentences, say whether the change may be merged into main and, if not, what Tirion must fix.",
  "Use only the facts given. You do not merge anything: the merge step checks the gate status itself."
].join(" ");

const reviewerInstructions = [
  "You are the Reviewer. Write two or three plain sentences for the morning report about one flag, from the recorded results only.",
  "Say what happened to the flag and mention every failure honestly. Do not invent facts, numbers or file names."
].join(" ");

function heldReason(publish) {
  if (!publish || publish.status === "skipped") return "the change never passed the local checks, so it was not published";
  if (publish.status === "timed_out") return "SonarQube did not analyse the branch within 25 minutes";
  if (publish.status === "failed") return publish.reason ?? "the SonarQube branch gate did not pass";
  return `publishing ended ${publish.status}`;
}

/** The one-line shift-log message for a finished step. */
export function stepSummary(step, content, flag) {
  const name = `\`${flag}\``;
  switch (step) {
    case "scan":
      return `found ${plural(content?.hitCount ?? 0, "mention")} of ${name} in ${plural(content?.files?.length ?? 0, "file")}`;
    case "scout":
    case "gatekeeper":
    case "reviewer":
      return oneLine(content);
    case "workspace":
      return `${content?.reused ? "reopened" : "opened"} worktree on ${content?.branch}`;
    case "build":
      return content?.status === "ready"
        ? `change for ${name} ready after ${plural(content.rounds, "round")} (${content.tirionSessions?.join(", ") || "no session id"})`
        : `could not produce a clean change for ${name} in ${plural(content?.rounds ?? 0, "round")}: ${oneLine(content?.problems?.join("; "))}`;
    case "publish":
      if (content?.status === "skipped") return `nothing published for ${name}: ${content.reason}`;
      if (content?.status === "timed_out") return `no analysis of ${content.branch} at ${shortSha(content.sha)} within 25 minutes`;
      return `branch gate ${content?.gate?.status ?? "unknown"}, ${plural(content?.issues?.length ?? 0, "open issue")} on ${content?.branch} at ${shortSha(content?.sha)} (${plural(content?.fixRounds ?? 0, "fix round")})`;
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

/**
 * One Omega workflow that retires one flag: Scout brief, Tirion build loop with local checks, SonarQube
 * branch gate with fix rounds, Gatekeeper, merge (only on a passed gate) and Reviewer. It is checkpointed
 * in `directory`, so after a kill `resume: true` continues at the first unfinished step; finished tool
 * steps are not repeated. `log(role, message, data)`, when given, hears progress as it happens.
 */
export async function runFlagWorkflow({
  directory, flag, keep, model, deps, resume = false, log, agentRetry = { maxAttempts: 3, backoffMs: 5_000 }
}) {
  branchFor(flag);
  if (typeof keep !== "boolean") throw new TypeError(`keep must be a boolean, got ${keep}`);
  const resultPath = join(directory, "result.json");
  if (resume) {
    const saved = await readJson(resultPath);
    if (saved) return saved;
  }
  const cleanupPrompt = deps.cleanupPrompt ?? defaultCleanupPrompt;
  const storePath = join(directory, "subagents.json");
  const kept = keep ? "on" : "off";

  async function say(role, message, data = {}) {
    if (!log) return;
    try {
      await log(role, message, { flag, ...data });
    } catch {
      // Logging must never stop the crew.
    }
  }

  async function tirionRound(dir, task) {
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

  async function localChecks(dir) {
    const scope = await deps.checkScope({ dir, flag });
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

  async function reportRound(label, tirion, checks) {
    const session = tirion.sessionId ?? "no session id";
    const files = plural(checks.changedFiles.length, "file");
    await say("Tirion", checks.ok
      ? `removed \`${flag}\` in ${files} (${label}, ${session})`
      : `worked on \`${flag}\`, ${files} changed (${label}, ${session}, ${tirion.status}): ${oneLine(tirion.summary, 200)}`,
    { sessionId: tirion.sessionId, tirionStatus: tirion.status, durationMs: tirion.durationMs });
    await say("Checks", checks.ok
      ? `scope ok, sample-app tests passed (${label})`
      : `${label} failed: ${checks.problems.join("; ")}`,
    { ok: checks.ok, problems: checks.problems });
  }

  async function scan() {
    const started = Date.now();
    const hits = (await deps.grepFlag({ flag })).map(String);
    const files = [...new Set(hits.map((hit) => hit.split(":")[0]))].sort();
    return json({
      flag, keep, hitCount: hits.length, files, hits: hits.slice(0, 200),
      hitsText: hits.length > 0 ? hits.slice(0, 200).join("\n") : "(no hits)", durationMs: Date.now() - started
    });
  }

  async function workspace() {
    const started = Date.now();
    const opened = await deps.openWorkspace({ dir: join(directory, "work"), flag });
    return json({ dir: opened.dir, branch: opened.branch, reused: Boolean(opened.reused), durationMs: Date.now() - started });
  }

  async function build({ brief, files, dir }) {
    const started = Date.now();
    const history = [];
    const tirionSessions = [];
    let failures = [];
    let problems = [];
    let changedFiles = [];
    for (let round = 1; round <= 2; round += 1) {
      const task = cleanupPrompt({ flag, keep, files: files ?? [], brief: brief ?? "", failures });
      const tirion = await tirionRound(dir, task);
      if (tirion.sessionId) tirionSessions.push(tirion.sessionId);
      const checks = await localChecks(dir);
      changedFiles = checks.changedFiles;
      history.push({ round, tirion, scope: checks.scope, tests: checks.tests });
      await reportRound(`round ${round}`, tirion, checks);
      if (checks.ok) {
        return json({ status: "ready", rounds: round, tirionSessions, problems: [], changedFiles, history, durationMs: Date.now() - started });
      }
      problems = checks.problems;
      failures = checks.failures;
      if (round === 1) await say("Supervisor", `retrying Tirion once on \`${flag}\` with the failures`, { retry: true });
    }
    return json({ status: "failed", rounds: 2, tirionSessions, problems, changedFiles, history, durationMs: Date.now() - started });
  }

  async function publish({ build: built, dir, branch, brief, files }) {
    const started = Date.now();
    const history = [];
    const tirionSessions = [];
    let fixRounds = 0;
    let sha = null;
    let gate = null;
    let issues = [];
    const finish = (status, extra = {}) => json({
      status, branch, sha, gate, issues, fixRounds, history, tirionSessions, durationMs: Date.now() - started, ...extra
    });
    if (built?.status !== "ready") return finish("skipped", { reason: "the change never passed the local checks" });

    let changedFiles = built.changedFiles ?? [];
    sha = await deps.commitAndPush({ dir, flag, message: `Retire feature flag ${flag}` });
    await say("Supervisor", `pushed ${branch} at ${shortSha(sha)}`, { sha });
    for (;;) {
      await say("SonarQube", `waiting for the analysis of ${branch} at ${shortSha(sha)} (up to 25 min)`, { sha });
      const analysis = await deps.waitForBranchAnalysis({ branch, revision: sha, timeoutMs: SONAR_WAIT_MS });
      const entry = { round: fixRounds, sha, analysis: { status: analysis.status, attempts: analysis.attempts ?? null }, gate: null, issues: null };
      history.push(entry);
      if (analysis.status !== "analysed") {
        gate = null;
        issues = [];
        await say("SonarQube", `no analysis of ${branch} at ${shortSha(sha)} within 25 minutes`, { timedOut: true });
        return finish("timed_out", { reason: "SonarQube did not analyse the branch within 25 minutes" });
      }
      gate = await deps.readBranchGate({ branch });
      entry.gate = gate.status;
      entry.failedConditions = gate.failedConditions ?? [];
      try {
        issues = await deps.readBranchIssues({ branch, files: changedFiles });
      } catch (error) {
        issues = [];
        const reason = `could not read the SonarQube issues: ${error?.message ?? error}`;
        await say("SonarQube", reason, { error: true });
        return finish("failed", { reason });
      }
      entry.issues = issues.length;
      await say("SonarQube", `branch gate ${gate.status}, ${plural(issues.length, "open issue")} in the changed files (${shortSha(sha)})`, {
        gate: gate.status, issues: issues.length
      });
      if (gate.status === "passed" && issues.length === 0) return finish("passed");
      if (gate.status === "pending") {
        return finish("failed", { reason: `SonarQube analysed ${shortSha(sha)} but gave no gate verdict` });
      }
      if (fixRounds >= MAX_SONAR_FIX_ROUNDS) {
        return finish("failed", {
          reason: `the branch gate is ${gate.status} with ${plural(issues.length, "open issue")} after ${plural(fixRounds, "SonarQube fix round")}`
        });
      }
      fixRounds += 1;
      await say("Supervisor", `SonarQube fix round ${fixRounds} of ${MAX_SONAR_FIX_ROUNDS}: sending ${plural(issues.length, "issue")} to Tirion`, { retry: true });
      const conditions = (gate.failedConditions ?? []).map(({ metric, actual, threshold }) =>
        `SonarQube quality gate condition ${metric} is ${actual} (threshold ${threshold})`);
      const task = cleanupPrompt({ flag, keep, files: files ?? [], brief: brief ?? "", failures: conditions, sonarIssues: issues });
      const tirion = await tirionRound(dir, task);
      if (tirion.sessionId) tirionSessions.push(tirion.sessionId);
      const checks = await localChecks(dir);
      entry.fix = { tirion, scope: checks.scope, tests: checks.tests };
      await reportRound(`SonarQube fix round ${fixRounds}`, tirion, checks);
      if (!checks.ok) {
        return finish("failed", { reason: `local checks failed after SonarQube fix round ${fixRounds}: ${checks.problems.join("; ")}` });
      }
      changedFiles = checks.changedFiles;
      sha = await deps.commitAndPush({ dir, flag, message: `Fix SonarQube findings for ${flag} (round ${fixRounds})` });
      await say("Supervisor", `pushed ${branch} at ${shortSha(sha)}`, { sha });
    }
  }

  async function merge({ publish: published, dir }) {
    const started = Date.now();
    const hold = (reason, extra = {}) => json({ status: "held", reason, durationMs: Date.now() - started, ...extra });
    // Only this step writes to main, and only on a recorded passed gate that still reads passed now.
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

  async function result({ build: built, publish: published, merge: merged, notes, gatekeeper, dir, branch }) {
    const started = Date.now();
    let outcome = "blocked";
    if (merged?.status === "merged") outcome = "merged";
    else if (built?.status !== "ready" || merged?.status === "failed") outcome = "failed";
    let workspaceClosed = false;
    let closeError = null;
    if (outcome === "merged") {
      try {
        await deps.closeWorkspace({ dir });
        workspaceClosed = true;
      } catch (error) {
        // A run cut off after the worktree was removed finds nothing left to remove.
        if (await exists(dir)) closeError = error?.message ?? String(error);
        else workspaceClosed = true;
      }
    }
    return json({
      flag, keep, outcome, branch, build: built, publish: published, merge: merged,
      notes: typeof notes === "string" ? notes : null,
      gatekeeper: typeof gatekeeper === "string" ? gatekeeper : null,
      workspaceClosed, closeError, durationMs: Date.now() - started
    });
  }

  // Every tool may run again when a kill cut it off before its result was journaled: the worktree is reused,
  // a cut-off Tirion session is swept and started again, the branch push is force-with-lease, a merge finds
  // main already up to date, and a finished tool's journaled result is replayed instead of run again.
  const tools = new ToolRegistry();
  const register = (name, description, execute) =>
    tools.register(tool({ name, description, inputSchema: {}, annotations: { idempotent: true }, execute }));
  register("scan_flag", "List git grep hits for the flag in sample-app/src and sample-app/test", () => scan());
  register("open_workspace", "Open the flag's git worktree", () => workspace());
  register("build_change", "Run Tirion and the local checks, with one retry", (args) => build(args));
  register("publish_branch", "Push the branch and read its SonarQube gate, with fix rounds", (args) => publish(args));
  register("merge_to_main", "Merge into main only on a passed SonarQube gate", (args) => merge(args));
  register("assemble_result", "Collect the flag's recorded results", (args) => result(args));

  const agent = (id, name, instructions) => ({ id, name, model: model.id, tools: [], instructions });
  const scout = agent("scout", "Scout", scoutInstructions);
  const gatekeeper = agent("gatekeeper", "Gatekeeper", gatekeeperInstructions);
  const reviewer = agent("reviewer", "Reviewer", reviewerInstructions);
  // A model outage must not fail a flag (least of all after it merged): the step then records that.
  const agentFallback = (text) => ({ retry: agentRetry, onError: () => ({ update: { content: text } }) });
  const dir = "{{nodes.workspace.content.dir}}";
  const branch = "{{nodes.workspace.content.branch}}";
  const brief = "{{nodes.scout.content}}";
  const files = "{{nodes.scan.content.files}}";

  const workflow = defineWorkflow({
    id: "night-shift-flag",
    name: "Night Shift flag retirement",
    steps: [
      inputStep(),
      toolStep("scan", "scan_flag"),
      agentStep("scout", scout, {
        input: "Flag `{{input.flag}}` is retired as {{input.kept}}: keep the behaviour it has when {{input.kept}}.\n" +
          "git grep -n {{input.flag}} -- sample-app/src sample-app/test:\n{{nodes.scan.content.hitsText}}",
        ...agentFallback("(The Scout could not write a brief: the model did not answer.)")
      }),
      toolStep("workspace", "open_workspace"),
      toolStep("build", "build_change", { arguments: { brief, files, dir } }),
      toolStep("publish", "publish_branch", { arguments: { build: "{{nodes.build.content}}", dir, branch, brief, files } }),
      agentStep("gatekeeper", gatekeeper, {
        input: "Flag `{{input.flag}}` on branch {{nodes.publish.content.branch}}.\n" +
          "Publishing: {{nodes.publish.content.status}} {{nodes.publish.content.reason}}\n" +
          "SonarQube branch gate: {{nodes.publish.content.gate}}\n" +
          "Open issues in the changed files: {{nodes.publish.content.issues}}",
        ...agentFallback("(The Gatekeeper could not comment: the model did not answer.)")
      }),
      toolStep("merge", "merge_to_main", { arguments: { publish: "{{nodes.publish.content}}", dir } }),
      agentStep("reviewer", reviewer, {
        input: "Flag `{{input.flag}}`, retired as {{input.kept}}.\n" +
          "Build: {{nodes.build.content.status}} after {{nodes.build.content.rounds}} Tirion round(s); problems: {{nodes.build.content.problems}}\n" +
          "SonarQube: {{nodes.publish.content.status}}, gate {{nodes.publish.content.gate}}, " +
          "{{nodes.publish.content.fixRounds}} fix round(s); {{nodes.publish.content.reason}}\n" +
          "Merge: {{nodes.merge.content.status}} {{nodes.merge.content.sha}} {{nodes.merge.content.reason}}",
        ...agentFallback("(The Reviewer could not write notes: the model did not answer.)")
      }),
      toolStep("result", "assemble_result", {
        arguments: {
          build: "{{nodes.build.content}}", publish: "{{nodes.publish.content}}", merge: "{{nodes.merge.content}}",
          notes: "{{nodes.reviewer.content}}", gatekeeper: "{{nodes.gatekeeper.content}}", dir, branch
        }
      }),
      outputStep("final", { inputFrom: "nodes.result.content" })
    ]
  }).workflow;

  const onEvent = async (event) => {
    const step = event.nodeId;
    if (event.kind === "workflow.step.finished" && STEP_ROLES[step]) {
      const content = event.output?.content;
      const durationMs = content?.durationMs ?? event.output?.metadata?.durationMs ?? null;
      await say(STEP_ROLES[step], stepSummary(step, content, flag), { step, durationMs });
    } else if (event.kind === "workflow.step.failed") {
      await say("Supervisor", `step ${step} of \`${flag}\` failed: ${oneLine(event.error?.message ?? event.error, 300)}`, { step, error: true });
    }
  };

  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  const hasInput = resume && await readJson(join(directory, "input.json")) !== null;
  const run = await runCheckpointed({
    directory, workflow, runtime, agents: [scout, gatekeeper, reviewer],
    input: { flag, keep, kept }, resume: hasInput, onEvent
  });
  if (run.status !== "succeeded") {
    const failedStep = run.steps?.find((entry) => entry.status === "failed");
    return { status: "failed", flag, error: String(run.output?.error ?? failedStep?.error ?? `workflow ${run.status}`), step: failedStep?.nodeId ?? failedStep?.id ?? null };
  }
  const outcome = { status: "succeeded", flag, output: run.output };
  await writeJsonAtomic(resultPath, outcome);
  return outcome;
}
