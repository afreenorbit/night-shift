import { join } from "node:path";
import { agentStep, defineWorkflow, inputStep, outputStep, tool, ToolRegistry, toolStep } from "@future-agi/omega-core";
import {
  awaitPullRequestGate, buildRounds, ciBroke, ciFailureLine, ciFailures, closeMergedWorkspace, commonStepSummary, CREW_STEPS,
  crewAgents, crewSay, describeFailedJobs, firstPush, json, localChecks, mergeStep, oneLine, openWorkspaceStep, outcomeOf, plural,
  prNote, pullRequestBody, pushBranch, runCrewWorkflow, savedOutcome, shortSha, SONAR_WAIT_MS, STEP_ROLES, stepLogger, tirionRound
} from "./crew-kit.mjs";
import { compareCodeUnits } from "./compare.mjs";
import { appLabel, CONFIG, searchPaths, testCommandText } from "./crew-config.mjs";
import { branchFor } from "./git-workspace.mjs";
import { cleanupPrompt as defaultCleanupPrompt } from "./tirion-worker.mjs";

export { shortSha, SONAR_WAIT_MS, STEP_ROLES };
/** Rounds in which Tirion fixes what SonarQube or GitHub Actions reported before the flag is blocked. */
export const MAX_SONAR_FIX_ROUNDS = 2;
/** The workflow's working steps, in order (the input and output steps are left out). */
export const FLAG_STEPS = CREW_STEPS;

/** The Scout's instructions; `flagUsage` (from the config) says how this codebase reads a flag. */
function scoutInstructions(config) {
  const negated = config.flagUsage ? "a negated check" : "a negated check such as !isEnabled(...)";
  return [
    `You are the Scout of a night crew that retires feature flags in the ${appLabel(config)}.`,
    ...(config.flagUsage ? [config.flagUsage] : []),
    "From the flag, the value it is retired with and the git grep hits, write a short brief for Tirion, the coding agent:",
    `which files mention the flag; for each check, which branch survives (say so plainly for ${negated});`,
    "and which tests exist only for the legacy behaviour. Facts only, taken from the hits; no code, no guesses, at most 12 lines."
  ].join(" ");
}

const gatekeeperInstructions = [
  "You are the Gatekeeper. You get the GitHub Actions result, the SonarQube Cloud quality gate and the open issues for a pull request that removes one feature flag.",
  "In at most two sentences, say whether the change may be merged into main and, if not, what Tirion must fix.",
  "Use only the facts given. You do not merge anything: the merge step checks the gate status itself."
].join(" ");

const reviewerInstructions = [
  "You are the Reviewer. Write two or three plain sentences for the morning report about one flag, from the recorded results only.",
  "Say what happened to the flag and mention every failure honestly. Do not invent facts, numbers or file names."
].join(" ");

/** The one-line shift-log message for a finished step. */
export function stepSummary(step, content, flag) {
  const name = `\`${flag}\``;
  switch (step) {
    case "scan":
      return `found ${plural(content?.hitCount ?? 0, "mention")} of ${name} in ${plural(content?.files?.length ?? 0, "file")}`;
    case "build":
      return content?.status === "ready"
        ? `change for ${name} ready after ${plural(content.rounds, "round")} (${content.tirionSessions?.join(", ") || "no session id"})`
        : `could not produce a clean change for ${name} in ${plural(content?.rounds ?? 0, "round")}: ${content?.declined ? oneLine(content.declined, 700) : oneLine(content?.problems?.join("; "))}`;
    case "publish":
      if (content?.status === "skipped") return `nothing published for ${name}: ${content.reason}`;
      if (content?.status === "timed_out") {
        return `no analysis of ${content.branch} at ${shortSha(content.sha)} within 25 minutes${prNote(content.pr?.number, content.pr?.url)}`;
      }
      if (content?.status === "failed" && ciBroke(content.ci)) {
        return `${ciFailureLine(content.ci, content.branch, content.sha)} (${plural(content.fixRounds ?? 0, "fix round")})${prNote(content.pr?.number, content.pr?.url)}`;
      }
      return `pull request gate ${content?.gate?.status ?? "unknown"}, ${plural(content?.issues?.length ?? 0, "open issue")} on ${content?.branch} at ${shortSha(content?.sha)} (${plural(content?.fixRounds ?? 0, "fix round")})${prNote(content?.pr?.number, content?.pr?.url)}`;
    default:
      return commonStepSummary(step, content, name);
  }
}

/**
 * One Omega workflow that retires one flag: Scout brief, Tirion build loop with local checks, pull request
 * with GitHub Actions and the SonarQube gate (and fix rounds), Gatekeeper, merge (only when both passed) and
 * Reviewer. It is checkpointed
 * in `directory`, so after a kill `resume: true` continues at the first unfinished step; finished tool
 * steps are not repeated. `log(role, message, data)`, when given, hears progress as it happens.
 * `legacyTests` are the approver's exact titles of the tests that check only the behaviour being removed: Tirion is
 * told to delete them, and the behaviour guard skips them.
 */
export async function runFlagWorkflow({
  directory, flag, keep, legacyTests, model, deps, resume = false, log, onEvent,
  agentRetry = { maxAttempts: 3, backoffMs: 5_000 }, config = CONFIG
}) {
  branchFor(flag);
  if (typeof keep !== "boolean") throw new TypeError(`keep must be a boolean, got ${keep}`);
  if (resume) {
    const saved = await savedOutcome(directory);
    if (saved) return saved;
  }
  const cleanupPrompt = deps.cleanupPrompt ?? defaultCleanupPrompt;
  const storePath = join(directory, "subagents.json");
  const kept = keep ? "on" : "off";
  const say = crewSay(log, { flag });
  const legacy = legacyTests?.length ? { legacyTests } : {};
  const testCommand = testCommandText(config);
  const searched = searchPaths(config);
  const checkScope = (dir) => () => deps.checkScope({ dir, flag, ...legacy });

  async function reportRound(label, tirion, checks) {
    const session = tirion.sessionId ?? "no session id";
    const files = plural(checks.changedFiles.length, "file");
    await say("Tirion", checks.ok
      ? `removed \`${flag}\` in ${files} (${label}, ${session})`
      : `worked on \`${flag}\`, ${files} changed (${label}, ${session}, ${tirion.status}): ${oneLine(tirion.summary, 200)}`,
    { sessionId: tirion.sessionId, tirionStatus: tirion.status, durationMs: tirion.durationMs });
    await say("Checks", checks.ok
      ? `scope ok, ${testCommand} passed (${label})`
      : `${label} failed: ${checks.problems.join("; ")}`,
    { ok: checks.ok, problems: checks.problems });
  }

  async function scan() {
    const started = Date.now();
    const hits = (await deps.grepFlag({ flag })).map((hit) => String(hit));
    const files = [...new Set(hits.map((hit) => hit.split(":")[0]))].sort(compareCodeUnits);
    return json({
      flag, keep, hitCount: hits.length, files, hits: hits.slice(0, 200),
      hitsText: hits.length > 0 ? hits.slice(0, 200).join("\n") : "(no hits)", durationMs: Date.now() - started
    });
  }

  function build({ brief, files, dir }) {
    return buildRounds({
      deps, dir, storePath, checkScope: checkScope(dir), report: reportRound,
      makeTask: (failures) => cleanupPrompt({ flag, keep, files: files ?? [], brief: brief ?? "", failures, ...legacy }),
      onRetry: () => say("Supervisor", `retrying Tirion once on \`${flag}\` with the failures`, { retry: true })
    });
  }

  async function publish({ build: built, dir, branch, brief, files }) {
    const started = Date.now();
    const history = [];
    const tirionSessions = [];
    let fixRounds = 0;
    let sha = null;
    let gate = null;
    let issues = [];
    let ci = null;
    let pr = null;
    const title = `Retire feature flag ${flag}`;
    const finish = (status, extra = {}) => json({
      status, branch, sha, pr, title, sessions: [...(built?.tirionSessions ?? []), ...tirionSessions],
      gate, issues, ci, fixRounds, history, tirionSessions, durationMs: Date.now() - started, ...extra
    });
    if (built?.status !== "ready") return finish("skipped", { reason: "the change never passed the local checks" });

    // One fix round (SonarQube findings or a GitHub Actions failure): Tirion, the local checks, and a new push.
    async function fixRound(entry, { kind, failures, sonarIssues = [], commit }) {
      const label = `${kind === "ci" ? "GitHub Actions" : "SonarQube"} fix round ${fixRounds}`;
      const task = cleanupPrompt({ flag, keep, files: files ?? [], brief: brief ?? "", failures, sonarIssues, ...legacy }) + "\nRepair round: leave the test directory unchanged. If tests must change, explain why for human review.";
      const tirion = await tirionRound(deps, { dir, task, storePath });
      if (tirion.sessionId) tirionSessions.push(tirion.sessionId);
      const checks = await localChecks(deps, { dir, checkScope: checkScope(dir) });
      entry.fix = { kind, tirion, scope: checks.scope, tests: checks.tests };
      await reportRound(label, tirion, checks);
      if (!checks.ok) return `local checks failed after ${label}: ${checks.problems.join("; ")}`;
      try {
        sha = await pushBranch({ deps, say, dir, name: flag, branch, message: commit, repairBase: sha });
      } catch (error) {
        if (error.code !== "REPAIR_CHANGED_TESTS" && error.code !== "BRANCH_MOVED") throw error;
        entry.fix.hold = error.message;
        await say("Supervisor", error.message, { error: true });
        return error.message;
      }
      return null;
    }

    const first = await firstPush({ deps, say, dir, name: flag, branch, message: `Retire feature flag ${flag}` });
    if (first.error) return finish("failed", { reason: first.error });
    ({ sha, repairs: fixRounds } = first);
    for (;;) {
      const verdict = await awaitPullRequestGate({ deps, say, branch, sha, title, body: pullRequestBody({ brief, build: built }) });
      pr = verdict.pr ?? pr;
      if (!verdict.pr) return finish("failed", { reason: verdict.error });
      const entry = { round: fixRounds, sha, analysis: verdict.analysis, gate: null, issues: null };
      history.push(entry);
      ci = verdict.ci ?? null;
      if (ci) entry.ci = ci;
      if (ciBroke(ci)) {
        // CI failed (usually before SonarQube could analyse anything): a failed round like a failing gate.
        gate = verdict.gate ?? null;
        if (fixRounds >= MAX_SONAR_FIX_ROUNDS) {
          return finish("failed", { reason: `${ciFailureLine(ci, branch, sha)} after ${plural(fixRounds, "fix round")}` });
        }
        fixRounds += 1;
        await say("Supervisor", `GitHub Actions fix round ${fixRounds} of ${MAX_SONAR_FIX_ROUNDS}: sending ${describeFailedJobs(ci) || "the failed run"} and the ${testCommand} output to Tirion`, { retry: true });
        const { failures, tests } = await ciFailures(deps, { dir, ci, branch, sha });
        entry.localTests = tests;
        const failed = await fixRound(entry, { kind: "ci", failures, commit: `Fix GitHub Actions failures for ${flag} (round ${fixRounds})` });
        if (failed) return finish("failed", { reason: failed });
        continue;
      }
      if (!verdict.gate) {
        return finish("timed_out", { reason: verdict.error ?? "SonarQube did not analyse the pull request within 25 minutes" });
      }
      gate = verdict.gate;
      entry.gate = gate.status;
      entry.failedConditions = gate.failedConditions ?? [];
      try {
        issues = await deps.readPullRequestIssues({ pullRequestNumber: pr.number });
      } catch (error) {
        issues = [];
        const reason = `could not read the SonarQube issues: ${error?.message ?? error}`;
        await say("SonarQube", reason, { error: true });
        return finish("failed", { reason });
      }
      entry.issues = issues.length;
      // Kept for the morning report: once fixed, the findings are gone from the final result.
      entry.issueRules = [...new Set(issues.map((issue) => issue.rule).filter(Boolean))];
      await say("SonarQube", `PR #${pr.number} gate ${gate.status}, ${plural(issues.length, "open issue")} on the pull request (${shortSha(sha)})`, {
        gate: gate.status, issues: issues.length, prNumber: pr.number, prUrl: pr.url
      });
      if (gate.status === "passed" && issues.length === 0) {
        if (ci?.status === "passed") return finish("passed");
        return finish("failed", { reason: `GitHub Actions did not pass on ${branch} at ${shortSha(sha)} (${ci?.status ?? "no result"})` });
      }
      if (gate.status === "pending") {
        return finish("failed", { reason: `SonarQube analysed ${shortSha(sha)} but gave no gate verdict` });
      }
      if (fixRounds >= MAX_SONAR_FIX_ROUNDS) {
        return finish("failed", {
          reason: `the pull request gate is ${gate.status} with ${plural(issues.length, "open issue")} after ${plural(fixRounds, "SonarQube fix round")}`
        });
      }
      fixRounds += 1;
      await say("Supervisor", `SonarQube fix round ${fixRounds} of ${MAX_SONAR_FIX_ROUNDS}: sending ${plural(issues.length, "issue")} to Tirion`, { retry: true });
      const conditions = (gate.failedConditions ?? []).map(({ metric, actual, threshold }) =>
        `SonarQube quality gate condition ${metric} is ${actual} (threshold ${threshold})`);
      const failed = await fixRound(entry, {
        kind: "sonar", failures: conditions, sonarIssues: issues, commit: `Fix SonarQube findings for ${flag} (round ${fixRounds})`
      });
      if (failed) return finish("failed", { reason: failed });
    }
  }

  async function result({ build: built, publish: published, merge: merged, notes, gatekeeper, dir, branch }) {
    const started = Date.now();
    const outcome = outcomeOf(built, merged);
    const closed = await closeMergedWorkspace(deps, { outcome, dir });
    return json({
      flag, keep, outcome, branch, build: built, publish: published, merge: merged,
      notes: typeof notes === "string" ? notes : null,
      gatekeeper: typeof gatekeeper === "string" ? gatekeeper : null,
      ...closed, durationMs: Date.now() - started
    });
  }

  // Every tool may run again when a kill cut it off before its result was journaled: the worktree is reused,
  // a cut-off Tirion session is swept and started again, the branch push is force-with-lease, a merge finds
  // main already up to date, and a finished tool's journaled result is replayed instead of run again.
  const tools = new ToolRegistry();
  const register = (name, description, execute) =>
    tools.register(tool({ name, description, inputSchema: {}, annotations: { idempotent: true }, execute }));
  register("scan_flag", `List git grep hits for the flag in ${searched.join(" and ")}`, () => scan());
  register("open_workspace", "Open the flag's git worktree", () => openWorkspaceStep(deps, { dir: join(directory, "work"), name: flag }));
  register("build_change", "Run Tirion and the local checks, with one retry", (args) => build(args));
  register("publish_branch", "Push the branch, open its pull request and read its checks and SonarQube gate, with fix rounds", (args) => publish(args));
  register("merge_to_main", "Merge the pull request only when GitHub Actions and its SonarQube gate passed", (args) => mergeStep(deps, { ...args, dir: join(directory, "work"), say, checkScope: checkScope(join(directory, "work")) }));
  register("assemble_result", "Collect the flag's recorded results", (args) => result(args));

  const { agent, fallback } = crewAgents(model, agentRetry);
  const scout = agent("scout", "Scout", scoutInstructions(config));
  const gatekeeper = agent("gatekeeper", "Gatekeeper", gatekeeperInstructions);
  const reviewer = agent("reviewer", "Reviewer", reviewerInstructions);
  // A model outage must not fail a flag (least of all after it merged): the step then records that.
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
          `git grep -n {{input.flag}} -- ${searched.join(" ")}:\n{{nodes.scan.content.hitsText}}`,
        ...fallback("(The Scout could not write a brief: the model did not answer.)")
      }),
      toolStep("workspace", "open_workspace"),
      toolStep("build", "build_change", { arguments: { brief, files, dir } }),
      toolStep("publish", "publish_branch", { arguments: { build: "{{nodes.build.content}}", dir, branch, brief, files } }),
      agentStep("gatekeeper", gatekeeper, {
        input: "Flag `{{input.flag}}` on branch {{nodes.publish.content.branch}}.\n" +
          "Publishing: {{nodes.publish.content.status}} {{nodes.publish.content.reason}}\n" +
          "GitHub Actions: {{nodes.publish.content.ci}}\n" +
          "Pull request: {{nodes.publish.content.pr}}\n" +
          "SonarQube pull request gate: {{nodes.publish.content.gate}}\n" +
          "Open issues on the pull request: {{nodes.publish.content.issues}}",
        ...fallback("(The Gatekeeper could not comment: the model did not answer.)")
      }),
      toolStep("merge", "merge_to_main", { arguments: { publish: "{{nodes.publish.content}}" } }),
      agentStep("reviewer", reviewer, {
        input: "Flag `{{input.flag}}`, retired as {{input.kept}}.\n" +
          "Build: {{nodes.build.content.status}} after {{nodes.build.content.rounds}} Tirion round(s); problems: {{nodes.build.content.problems}}\n" +
          "SonarQube: {{nodes.publish.content.status}}, gate {{nodes.publish.content.gate}}, " +
          "{{nodes.publish.content.fixRounds}} fix round(s); {{nodes.publish.content.reason}}\n" +
          "Pull request: {{nodes.publish.content.pr}}\n" +
          "Merge: {{nodes.merge.content.status}} {{nodes.merge.content.sha}} {{nodes.merge.content.reason}}",
        ...fallback("(The Reviewer could not write notes: the model did not answer.)")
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

  const logStep = stepLogger({ say, subject: `\`${flag}\``, summary: (step, content) => stepSummary(step, content, flag) });
  return runCrewWorkflow({
    directory, workflow, tools, model, agents: [scout, gatekeeper, reviewer],
    input: { flag, keep, kept }, resume,
    onEvent: async (event) => {
      await logStep(event);
      await onEvent?.(event);
    },
    tags: { flag }
  });
}
