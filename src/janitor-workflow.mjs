import { join } from "node:path";
import { agentStep, defineWorkflow, inputStep, outputStep, tool, ToolRegistry, toolStep } from "@future-agi/omega-core";
import {
  awaitPullRequestGate, buildRounds, ciBroke, ciFailureLine, ciFailures, closeMergedWorkspace, commonStepSummary, CREW_STEPS,
  crewAgents, crewSay, describeFailedJobs, firstPush, json, localChecks, mergeStep, oneLine, openWorkspaceStep, outcomeOf, plural,
  prNote, pullRequestBody, pushBranch, runCrewWorkflow, savedOutcome, shortSha, stepLogger, tirionRound
} from "./crew-kit.mjs";
import { compareCodeUnits } from "./compare.mjs";
import { appLabel, CONFIG, testCommandText } from "./crew-config.mjs";
import { branchFor } from "./git-workspace.mjs";
import { sonarFixPrompt as defaultSonarFixPrompt } from "./tirion-worker.mjs";

/** The janitor workflow's working steps, in order: the same as a flag's, so restarts read them the same way. */
export const JANITOR_STEPS = CREW_STEPS;
/** Rounds in which Tirion fixes what SonarQube or GitHub Actions reported before the job is blocked (shared, like a flag's). */
export const MAX_FIX_ROUNDS = 2;

const REPAIR_NOTE = "Repair round: leave the test directory unchanged. If tests must change, explain why for human review.";

const scoutInstructions = (config) => [
  `You are the Scout of a night crew that, when no feature flag is due, fixes open SonarQube issues in the ${appLabel(config)}.`,
  "From the file and its open SonarQube issues on main, write a short brief for Tirion, the coding agent:",
  "for each issue, its line and rule, and how to fix it without changing behaviour (same exports, results and errors).",
  "Facts only, taken from the issue list; no code, no guesses, at most 12 lines."
].join(" ");

const gatekeeperInstructions = [
  "You are the Gatekeeper. You get the GitHub Actions result and the SonarQube Cloud quality gate for a pull request that fixes SonarQube issues in one file,",
  "and which of the targeted issues are gone on that pull request. In at most two sentences, say whether the change may be merged",
  "into main and, if not, what is wrong. Use only the facts given. You do not merge anything: the merge step checks the gate itself."
].join(" ");

const reviewerInstructions = [
  "You are the Reviewer. Write two or three plain sentences for the morning report about one SonarQube janitor job,",
  "from the recorded results only. Say which issues were fixed and whether the change reached main, and mention every failure honestly.",
  "Do not invent facts, numbers or file names."
].join(" ");

function issueText({ key, rule, severity, message, line }) {
  return `- line ${line ?? "?"} [${severity ?? "UNKNOWN"}] ${rule ?? "rule?"}: ${message ?? ""} (${key ?? "no key"})`;
}

function issueId({ key, rule, line, message }) {
  return JSON.stringify([key ?? null, rule ?? null, line ?? null, message ?? null]);
}

/**
 * Which targeted issues are gone from the branch. An issue still counts as open when the branch has an issue
 * with its key or, since SonarQube may key a branch's issues anew, one with the same rule and message in the
 * file (each branch issue matches at most one targeted issue). `other` lists the branch issues that matched none.
 */
export function matchTargetedIssues(targeted, branchIssues) {
  const pool = [...(branchIssues ?? [])];
  const take = (predicate) => {
    const index = pool.findIndex((candidate) => predicate(candidate));
    return index === -1 ? false : Boolean(pool.splice(index, 1));
  };
  const open = new Set();
  for (const issue of targeted) {
    if (issue.key && take((candidate) => candidate.key === issue.key)) open.add(issue);
  }
  for (const issue of targeted) {
    if (open.has(issue)) continue;
    if (take((candidate) => candidate.rule === issue.rule && candidate.message === issue.message)) open.add(issue);
  }
  return {
    fixed: targeted.filter((issue) => !open.has(issue)),
    remaining: targeted.filter((issue) => open.has(issue)),
    other: pool
  };
}

/** The one-line shift-log message for a finished janitor step. */
export function janitorStepSummary(step, content, job, file) {
  const where = `\`${file}\``;
  switch (step) {
    case "scan":
      return `SonarQube janitor: ${plural(content?.issueCount ?? 0, "open issue")} in ${where} on main (${(content?.rules ?? []).join(", ") || "no rules"})`;
    case "build":
      return content?.status === "ready"
        ? `SonarQube janitor change for ${where} ready after ${plural(content.rounds, "round")} (${content.tirionSessions?.join(", ") || "no session id"})`
        : `SonarQube janitor could not produce a clean change for ${where} in ${plural(content?.rounds ?? 0, "round")}: ${content?.declined ? oneLine(content.declined, 700) : oneLine(content?.problems?.join("; "))}`;
    case "publish":
      if (content?.status === "skipped") return `nothing published for \`${job}\`: ${content.reason}`;
      if (content?.status === "timed_out") {
        return `no analysis of ${content.branch} at ${shortSha(content.sha)} within 25 minutes${prNote(content.pr?.number, content.pr?.url)}`;
      }
      if (content?.status === "failed" && ciBroke(content.ci)) {
        return `${ciFailureLine(content.ci, content.branch, content.sha)} (${plural(content.fixRounds ?? 0, "fix round")})${prNote(content.pr?.number, content.pr?.url)}`;
      }
      return `pull request gate ${content?.gate?.status ?? "unknown"}, ${content?.fixedIssues?.length ?? 0} of ` +
        `${plural((content?.fixedIssues?.length ?? 0) + (content?.remainingIssues?.length ?? 0), "targeted issue")} gone on ${content?.branch} at ${shortSha(content?.sha)}` +
        ((content?.fixRounds ?? 0) > 0 ? ` (${plural(content.fixRounds, "fix round")})` : "") +
        prNote(content?.pr?.number, content?.pr?.url);
    default:
      return commonStepSummary(step, content, `\`${job}\``);
  }
}

/**
 * One Omega workflow for one SonarQube janitor job: fix the given open `issues` of one `file` under the app's src
 * folder without changing behaviour. Scout brief, Tirion build loop with local checks (only that file and
 * the app's test folder may change; tests pass; main's own tests pass unedited), push, pull request with GitHub
 * Actions, its SonarQube gate and issues (passed only when both passed, no issue is on the pull request and every
 * targeted issue is gone) and up to two fix rounds for what GitHub Actions or SonarQube reported (a repair that
 * changes tests is held for a person), Gatekeeper, merge (only when passed),
 * Reviewer. Checkpointed in `directory` and resumable like the flag workflow. The worktree lives in
 * `workDir`; with `fresh`, one a failed earlier attempt left there is removed first.
 */
export async function runJanitorWorkflow({
  directory, job, file, issues, workDir = join(directory, "work"), fresh = false, model, deps, resume = false, log,
  agentRetry = { maxAttempts: 3, backoffMs: 5_000 }, config = CONFIG
}) {
  branchFor(job);
  if (typeof file !== "string" || !file.startsWith(`${config.app.src}/`)) {
    throw new TypeError(`The SonarQube janitor only fixes files under ${config.app.src}, got ${file}`);
  }
  const testCommand = testCommandText(config);
  if (!Array.isArray(issues) || issues.length === 0) throw new TypeError("A janitor job needs at least one issue");
  if (resume) {
    const saved = await savedOutcome(directory);
    if (saved) return saved;
  }
  const sonarFixPrompt = deps.sonarFixPrompt ?? defaultSonarFixPrompt;
  const storePath = join(directory, "subagents.json");
  const say = crewSay(log, { job, file });
  const targeted = json(issues);
  const checkScope = (dir) => () => deps.checkJanitorScope({ dir, file, job });

  async function reportRound(label, tirion, checks) {
    const session = tirion.sessionId ?? "no session id";
    const files = plural(checks.changedFiles.length, "file");
    await say("Tirion", checks.ok
      ? `SonarQube janitor changed \`${file}\` for ${plural(targeted.length, "issue")}, ${files} changed (${label}, ${session})`
      : `SonarQube janitor worked on \`${file}\`, ${files} changed (${label}, ${session}, ${tirion.status}): ${oneLine(tirion.summary, 200)}`,
    { sessionId: tirion.sessionId, tirionStatus: tirion.status, durationMs: tirion.durationMs });
    await say("Checks", checks.ok
      ? `scope ok (only ${file} and ${config.app.test}), ${testCommand} passed (${label})`
      : `${label} failed: ${checks.problems.join("; ")}`,
    { ok: checks.ok, problems: checks.problems });
  }

  function scan() {
    const rules = [...new Set(targeted.map((issue) => issue.rule))].sort(compareCodeUnits);
    return json({
      job, file, issueCount: targeted.length, keys: targeted.map((issue) => issue.key), rules, issues: targeted,
      issuesText: targeted.map((issue) => issueText(issue)).join("\n"), durationMs: 0
    });
  }

  function build({ brief, dir }) {
    return buildRounds({
      deps, dir, storePath, report: reportRound,
      checkScope: checkScope(dir),
      makeTask: (failures) => sonarFixPrompt({ file, issues: targeted, brief: brief ?? "", failures }),
      onRetry: () => say("Supervisor", `retrying Tirion once on the SonarQube janitor job \`${job}\` with the failures`, { retry: true })
    });
  }

  async function publish({ build: built, dir, branch, brief }) {
    const started = Date.now();
    const history = [];
    let sha = null;
    let gate = null;
    let fixedIssues = [];
    let remainingIssues = targeted;
    let otherIssues = [];
    let fixRounds = 0;
    let ci = null;
    const tirionSessions = [];
    let pr = null;
    const title = `SonarQube janitor: fix ${plural(targeted.length, "issue")} in ${file}`;
    const finish = (status, extra = {}) => json({
      status, branch, sha, pr, title, sessions: [...(built?.tirionSessions ?? []), ...tirionSessions],
      gate, issues: remainingIssues, fixedIssues, remainingIssues, otherIssues, ci, fixRounds,
      history, tirionSessions, durationMs: Date.now() - started, ...extra
    });
    if (built?.status !== "ready") return finish("skipped", { reason: "the change never passed the local checks" });

    // One fix round (SonarQube findings or a GitHub Actions failure): Tirion, the local checks, and a new push.
    // Returns why the job must stop, or null.
    async function fixRound(entry, { kind, failures, issues: toFix = targeted, commit }) {
      const label = `${kind === "ci" ? "GitHub Actions" : "SonarQube"} fix round ${fixRounds}`;
      const task = sonarFixPrompt({ file, issues: toFix, brief: brief ?? "", failures }) + `\n${REPAIR_NOTE}`;
      const tirion = await tirionRound(deps, { dir, task, storePath });
      if (tirion.sessionId) tirionSessions.push(tirion.sessionId);
      const checks = await localChecks(deps, { dir, checkScope: checkScope(dir) });
      entry.fix = { kind, tirion, scope: checks.scope, tests: checks.tests };
      await reportRound(label, tirion, checks);
      if (!checks.ok) return `local checks failed after ${label}: ${checks.problems.join("; ")}`;
      try {
        sha = await pushBranch({ deps, say, dir, name: job, branch, message: commit, repairBase: sha });
      } catch (error) {
        if (error.code !== "REPAIR_CHANGED_TESTS" && error.code !== "BRANCH_MOVED") throw error;
        entry.fix.hold = error.message;
        await say("Supervisor", error.message, { error: true });
        return error.message;
      }
      return null;
    }

    const first = await firstPush({ deps, say, dir, name: job, branch, message: title });
    if (first.error) return finish("failed", { reason: first.error });
    ({ sha, repairs: fixRounds } = first);
    // GitHub Actions and SonarQube fix rounds share MAX_FIX_ROUNDS, like a flag's.
    for (;;) {
      const verdict = await awaitPullRequestGate({ deps, say, branch, sha, title, body: pullRequestBody({ brief, build: built }) });
      pr = verdict.pr ?? pr;
      if (!verdict.pr) return finish("failed", { reason: verdict.error });
      const entry = { round: fixRounds, sha, analysis: verdict.analysis, gate: null, issues: null };
      history.push(entry);
      ci = verdict.ci ?? null;
      if (ci) entry.ci = ci;
      if (ciBroke(ci)) {
        gate = verdict.gate ?? null;
        if (fixRounds >= MAX_FIX_ROUNDS) {
          return finish("failed", { reason: `${ciFailureLine(ci, branch, sha)} after ${plural(fixRounds, "fix round")}` });
        }
        fixRounds += 1;
        await say("Supervisor", `GitHub Actions fix round ${fixRounds} of ${MAX_FIX_ROUNDS}: sending ${describeFailedJobs(ci) || "the failed run"} and the ${testCommand} output to Tirion`, { retry: true });
        const { failures, tests } = await ciFailures(deps, { dir, ci, branch, sha });
        entry.localTests = tests;
        const failed = await fixRound(entry, { kind: "ci", failures, commit: `SonarQube janitor: fix GitHub Actions failures in ${file} (round ${fixRounds})` });
        if (failed) return finish("failed", { reason: failed });
        continue;
      }
      if (!verdict.gate) return finish("timed_out", { reason: verdict.error ?? "SonarQube did not analyse the pull request within 25 minutes" });
      gate = verdict.gate;
      entry.gate = gate.status;
      entry.failedConditions = gate.failedConditions ?? [];
      let prIssues;
      try {
        prIssues = await deps.readPullRequestIssues({ pullRequestNumber: pr.number });
      } catch (error) {
        const reason = `could not read the SonarQube issues of pull request #${pr.number}: ${error?.message ?? error}`;
        await say("SonarQube", reason, { error: true });
        return finish("failed", { reason });
      }
      ({ fixed: fixedIssues, remaining: remainingIssues, other: otherIssues } =
        matchTargetedIssues(targeted, prIssues.filter((issue) => issue.file === file)));
      otherIssues = [...otherIssues, ...prIssues.filter((issue) => issue.file !== file)];
      const open = [...remainingIssues, ...otherIssues];
      // Every issue that blocks the pull request, so that the reports count a rejection the way they do a flag's.
      entry.issues = open.length;
      // Kept for the morning report: once fixed, the findings are gone from the final result.
      entry.issueRules = [...new Set(open.map((issue) => issue.rule).filter(Boolean))];
      await say("SonarQube", `SonarQube janitor: PR #${pr.number} gate ${gate.status}; ${fixedIssues.length} of ` +
        `${plural(targeted.length, "targeted issue")} gone from ${file} on ${branch} (${shortSha(sha)})`, {
        gate: gate.status, fixed: fixedIssues.length, remaining: remainingIssues.length, prNumber: pr.number, prUrl: pr.url
      });
      if (gate.status === "passed" && open.length === 0) {
        if (ci?.status === "passed") return finish("passed");
        return finish("failed", { reason: `GitHub Actions did not pass on ${branch} at ${shortSha(sha)} (${ci?.status ?? "no result"})` });
      }
      if (gate.status === "pending") {
        return finish("failed", { reason: `SonarQube analysed ${shortSha(sha)} but gave no gate verdict` });
      }
      if (fixRounds >= MAX_FIX_ROUNDS) {
        const reasons = [];
        if (gate.status !== "passed") reasons.push(`the pull request gate is ${gate.status}`);
        if (otherIssues.length > 0) reasons.push(`the pull request has ${plural(otherIssues.length, "other open SonarQube issue")}`);
        if (remainingIssues.length > 0) {
          reasons.push(`${remainingIssues.length} of the ${plural(targeted.length, "targeted issue")} ${remainingIssues.length === 1 ? "is" : "are"} still open on ${branch}`);
        }
        return finish("failed", { reason: `${reasons.join(" and ")} after ${plural(fixRounds, "SonarQube fix round")}` });
      }
      fixRounds += 1;
      await say("Supervisor", `SonarQube fix round ${fixRounds} of ${MAX_FIX_ROUNDS}: sending ${plural(open.length, "issue")} to Tirion`, { retry: true });
      const inFile = open.filter((issue) => remainingIssues.includes(issue) || issue.file === file);
      const elsewhere = open.filter((issue) => !inFile.includes(issue));
      const failures = [
        ...(gate.failedConditions ?? []).map(({ metric, actual, threshold }) =>
          `SonarQube quality gate condition ${metric} is ${actual} (threshold ${threshold})`),
        ...elsewhere.map(({ file: where, line, rule, message }) =>
          `SonarQube issue on the pull request in ${where ?? "another file"}${line ? `:${line}` : ""} ${rule ?? "rule?"}: ${message ?? ""}`)
      ];
      const failed = await fixRound(entry, {
        kind: "sonar", failures, issues: inFile.length > 0 ? inFile : targeted,
        commit: `SonarQube janitor: fix SonarQube findings in ${file} (round ${fixRounds})`
      });
      if (failed) return finish("failed", { reason: failed });
    }
  }

  async function result({ build: built, publish: published, merge: merged, notes, gatekeeper, dir, branch }) {
    const started = Date.now();
    const outcome = outcomeOf(built, merged);
    // Only what reached main counts as fixed.
    const fixedIssues = outcome === "merged" ? published?.fixedIssues ?? [] : [];
    const fixedIds = new Set(fixedIssues.map((issue) => issueId(issue)));
    const remainingIssues = targeted.filter((issue) => !fixedIds.has(issueId(issue)));
    const closed = await closeMergedWorkspace(deps, { outcome, dir });
    return json({
      job, file, outcome, branch, issues: targeted, fixedIssues, remainingIssues,
      build: built, publish: published, merge: merged,
      notes: typeof notes === "string" ? notes : null,
      gatekeeper: typeof gatekeeper === "string" ? gatekeeper : null,
      ...closed, durationMs: Date.now() - started
    });
  }

  // As in the flag workflow, every tool may run again after a kill cut it off before its result was journaled.
  const tools = new ToolRegistry();
  const register = (name, description, execute) =>
    tools.register(tool({ name, description, inputSchema: {}, annotations: { idempotent: true }, execute }));
  register("scan_issues", "List the open SonarQube issues this job fixes", () => scan());
  register("open_workspace", "Open the janitor job's git worktree", () => openWorkspaceStep(deps, { dir: workDir, name: job, fresh }));
  register("build_change", "Run Tirion and the local checks, with one retry", (args) => build(args));
  register("publish_branch", "Push the branch, open its pull request and read its checks, SonarQube gate and issues, with fix rounds", (args) => publish(args));
  register("merge_to_main", "Merge the pull request only when GitHub Actions and its SonarQube gate passed", (args) => mergeStep(deps, { ...args, dir: workDir, say, checkScope: checkScope(workDir) }));
  register("assemble_result", "Collect the job's recorded results", (args) => result(args));

  const { agent, fallback } = crewAgents(model, agentRetry);
  const scout = agent("scout", "Scout", scoutInstructions(config));
  const gatekeeper = agent("gatekeeper", "Gatekeeper", gatekeeperInstructions);
  const reviewer = agent("reviewer", "Reviewer", reviewerInstructions);
  const dir = "{{nodes.workspace.content.dir}}";
  const branch = "{{nodes.workspace.content.branch}}";

  const workflow = defineWorkflow({
    id: "night-shift-sonar-janitor",
    name: "Night Shift SonarQube janitor",
    steps: [
      inputStep(),
      toolStep("scan", "scan_issues"),
      agentStep("scout", scout, {
        input: "File `{{input.file}}` has these open SonarQube issues on main; fix them without changing behaviour:\n" +
          "{{nodes.scan.content.issuesText}}",
        ...fallback("(The Scout could not write a brief: the model did not answer.)")
      }),
      toolStep("workspace", "open_workspace"),
      toolStep("build", "build_change", { arguments: { brief: "{{nodes.scout.content}}", dir } }),
      toolStep("publish", "publish_branch", { arguments: { build: "{{nodes.build.content}}", dir, branch, brief: "{{nodes.scout.content}}" } }),
      agentStep("gatekeeper", gatekeeper, {
        input: "SonarQube janitor job `{{input.job}}` for `{{input.file}}` on branch {{nodes.publish.content.branch}}.\n" +
          "Publishing: {{nodes.publish.content.status}} {{nodes.publish.content.reason}}\n" +
          "GitHub Actions: {{nodes.publish.content.ci}}\n" +
          "Pull request: {{nodes.publish.content.pr}}\n" +
          "SonarQube pull request gate: {{nodes.publish.content.gate}}\n" +
          "Targeted issues gone on the pull request: {{nodes.publish.content.fixedIssues}}\n" +
          "Targeted issues still open on the pull request: {{nodes.publish.content.remainingIssues}}\n" +
          "Other issues on the pull request: {{nodes.publish.content.otherIssues}}",
        ...fallback("(The Gatekeeper could not comment: the model did not answer.)")
      }),
      toolStep("merge", "merge_to_main", { arguments: { publish: "{{nodes.publish.content}}" } }),
      agentStep("reviewer", reviewer, {
        input: "SonarQube janitor job `{{input.job}}` for `{{input.file}}` ({{input.issueCount}} open issues on main).\n" +
          "Build: {{nodes.build.content.status}} after {{nodes.build.content.rounds}} Tirion round(s); problems: {{nodes.build.content.problems}}\n" +
          "SonarQube: {{nodes.publish.content.status}}, gate {{nodes.publish.content.gate}}, " +
          "{{nodes.publish.content.fixRounds}} fix round(s); {{nodes.publish.content.reason}}\n" +
          "Gone on the pull request: {{nodes.publish.content.fixedIssues}}\n" +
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

  return runCrewWorkflow({
    directory, workflow, tools, model, agents: [scout, gatekeeper, reviewer],
    input: { job, file, issueCount: targeted.length }, resume,
    onEvent: stepLogger({ say, subject: `\`${job}\``, summary: (step, content) => janitorStepSummary(step, content, job, file) }),
    tags: { job }
  });
}
