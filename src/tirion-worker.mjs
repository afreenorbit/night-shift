import { resolve } from "node:path";
import {
  CommandSubagentRunner,
  FileSubagentSessionStore,
  LocalSandbox,
  SubagentSupervisor
} from "@future-agi/omega-core";
import { branchFor } from "./git-workspace.mjs";

export const TIRION_PROFILE_ID = "tirion-builder";
/** Fixed, so a restarted crew process recognises the sessions its dead predecessor left "running". */
export const TIRION_SUPERVISOR_ID = "night-shift:tirion-builder";
/** Tirion's own `--timeout` (seconds); the supervisor allows a minute more before it kills the process. */
export const TIRION_TIMEOUT_SECONDS = 900;
export const DEFAULT_TIMEOUT_MS = (TIRION_TIMEOUT_SECONDS + 60) * 1000;

const STALE_REASON = "Night Shift restarted while this Tirion session was running; the task was started again.";
const terminalStatuses = new Set(["succeeded", "failed", "timed_out", "cancelled"]);
const outputLimit = 4000;

/** The Tirion command line for one task. */
export function tirionArgs({ dir, task, model }) {
  return [
    "--cd", dir,
    "--mode", "build",
    "--access", "workspace",
    "--prompt-permission-mode", "fail-on-ask",
    "--no-subagents",
    "--timeout", String(TIRION_TIMEOUT_SECONDS),
    ...(model ? ["--build-base-model", model] : []),
    "--prompt", task
  ];
}

/**
 * The environment Tirion gets: the host's, without `ANTHROPIC_BASE_URL` (a host value without /v1 makes
 * Tirion's requests 404), without node:test's `NODE_TEST_CONTEXT` (it would break the `node --test`
 * runs Tirion makes when the crew itself runs under a test) and without the GitHub tokens (only the crew
 * opens and merges pull requests).
 */
export function tirionEnv(source = process.env) {
  const dropped = new Set(["ANTHROPIC_BASE_URL", "NODE_TEST_CONTEXT", "GITHUB_TOKEN", "GH_TOKEN"]);
  const env = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined || dropped.has(key.toUpperCase())) continue;
    env[key] = value;
  }
  return env;
}

/** A `.mjs`/`.js` stand-in (tests) runs through this Node binary; anything else is executed directly. */
function program(tirionBin) {
  return /\.(mjs|cjs|js)$/i.test(tirionBin)
    ? { command: process.execPath, prefix: [tirionBin] }
    : { command: tirionBin, prefix: [] };
}

/** Reads Tirion's `tirion: session sess_...` line and its last `tirion: completed|failed|incomplete ...` line. */
export function parseTirionOutput(text) {
  let sessionId = null;
  let summary = null;
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    const session = /^tirion: session (sess_[A-Za-z0-9_-]+)/.exec(trimmed);
    if (session) sessionId = session[1];
    if (/^tirion: (completed|failed|incomplete)\b/.test(trimmed)) summary = trimmed;
  }
  return { sessionId, summary };
}

function requireString(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`runTirion needs a non-empty ${name}`);
  }
}

/**
 * Runs one Tirion task in `dir` as an Omega code-agent worker, with the session recorded in a
 * `FileSubagentSessionStore` at `storePath`. A session for the same task that a dead supervisor left
 * "running" is swept as stale first, and the task starts again (`restarted: true`).
 */
export async function runTirion({
  dir, task, tirionBin, model, storePath, timeoutMs = DEFAULT_TIMEOUT_MS, supervisorId = TIRION_SUPERVISOR_ID
}) {
  requireString(dir, "dir");
  requireString(task, "task");
  requireString(tirionBin, "tirionBin");
  requireString(storePath, "storePath");
  const root = resolve(dir);
  const store = new FileSubagentSessionStore(resolve(storePath));
  const supervisor = new SubagentSupervisor({
    store,
    supervisorId,
    runner: new CommandSubagentRunner({ defaultTimeoutMs: timeoutMs })
  });
  let sandbox;
  try {
    const swept = await supervisor.sweepStaleSessions(STALE_REASON);
    const restarted = swept.some((record) => record.task === task);
    const live = (await store.list()).find((record) =>
      record.task === task && record.profileId === TIRION_PROFILE_ID && !terminalStatuses.has(record.status));
    if (live) {
      throw new Error(`A Tirion session for this task is still running: ${live.id} (process ${live.supervisorProcessId ?? "unknown"})`);
    }

    const { command, prefix } = program(tirionBin);
    const profile = {
      id: TIRION_PROFILE_ID,
      name: "Tirion",
      runtime: "code-agent",
      command,
      args: [...prefix, ...tirionArgs({ dir: root, task, model })],
      env: tirionEnv(),
      timeoutMs
    };
    // inheritEnv stays off: the profile env above is the whole environment, so nothing is added back.
    sandbox = new LocalSandbox({ mode: "local", root, timeoutMs, inheritEnv: false });
    let stdout = "";
    let stderr = "";
    const startedAt = Date.now();
    const started = await supervisor.start({
      task,
      profile,
      sandbox,
      stdin: "",
      timeoutMs,
      onStdoutChunk: (chunk) => { stdout += chunk; },
      onStderrChunk: (chunk) => { stderr += chunk; }
    });
    const record = await supervisor.wait(started.id);
    const result = record.result;
    const { sessionId, summary } = parseTirionOutput(`${result?.stdout || stdout}\n${result?.stderr || stderr}`);
    const exitCode = result?.exitCode ?? null;
    return {
      status: record.status,
      exitCode,
      durationMs: result?.durationMs ?? Date.now() - startedAt,
      summary: summary ?? `no tirion summary line (${record.status}, exit code ${exitCode}${record.error ? `: ${record.error}` : ""})`,
      sessionId,
      restarted,
      recordId: record.id
    };
  } finally {
    await sandbox?.dispose?.();
    supervisor.dispose();
  }
}

function lastChars(text, limit = outputLimit) {
  return text.length > limit ? `...${text.slice(-limit)}` : text;
}

function issueLine({ rule, severity, message, file, line }) {
  const where = file ? `${file}${line ? `:${line}` : ""}` : "(file unknown)";
  return `- ${where} [${severity ?? "UNKNOWN"}] ${rule ?? "rule?"}: ${message ?? ""}`.trimEnd();
}

// Tirion runs with `--prompt-permission-mode fail-on-ask`, so every prompt keeps it to commands that need no approval.
const commandRules = [
  "## Commands",
  "Nobody can approve commands during this run, so anything that needs approval fails.",
  "- Read and edit files only with your file tools.",
  "- The only commands you may run are `npm test`, `node --test sample-app/test/*.test.mjs` and plain `git` commands such as `git status` or `git diff`.",
  "- No inline code: no `node -e` or `--eval`, no `$(...)` command substitution, and no piping code into an interpreter."
];

// The crew runs the whole suite before it pushes, and GitHub Actions runs it on the branch.
const wholeSuiteRule = "- The whole repository's tests must pass, not only sample-app's: run `npm test` too. " +
  "If a failing test outside sample-app/ can only be fixed outside sample-app/, change nothing there and say so in your summary.";

function failureList(failures) {
  return (Array.isArray(failures) ? failures : [failures])
    .map((failure) => String(failure ?? "").trim())
    .filter(Boolean);
}

/** The Scout's brief and the previous round's failures, appended to `parts`. */
function pushBriefAndFailures(parts, brief, failures) {
  const scoutBrief = String(brief ?? "").trim();
  if (scoutBrief) {
    parts.push("", "## Scout's brief", lastChars(scoutBrief, 3000));
  }
  const failed = failureList(failures);
  if (failed.length > 0) {
    parts.push("", "## Previous attempt failed", "Your previous change failed these checks. Fix the cause, not the checks:");
    for (const failure of failed) {
      parts.push("", "```", lastChars(failure), "```");
    }
  }
}

/**
 * The task text for Tirion: retire one flag in sample-app/, plus the Scout's brief and what the previous
 * round got wrong. Tirion runs with `--prompt-permission-mode fail-on-ask`, so the prompt keeps it to
 * commands that need no approval.
 */
export function cleanupPrompt({ flag, keep, files = [], brief = "", failures = [], sonarIssues = [] }) {
  branchFor(flag);
  if (typeof keep !== "boolean") throw new TypeError(`keep must be a boolean, got ${keep}`);
  const kept = keep ? "on" : "off";
  const dropped = keep ? "off" : "on";

  const parts = [
    `Remove the retired feature flag \`${flag}\` from sample-app/.`,
    "",
    `The flag is retired as "${kept}": keep the behaviour the code has when \`${flag}\` is ${kept}, permanently.`,
    `- Wherever sample-app/src checks \`${flag}\` (isEnabled("${flag}", ...), including negated checks such as !isEnabled(...)), keep the branch that runs when the flag is ${kept}, delete the branch for ${dropped}, and drop the check itself.`,
    "- Remove helpers, parameters and imports that become unused because of this, and nothing else.",
    `- In sample-app/test, delete only tests that exist solely for the legacy behaviour (the flag ${dropped}); update the remaining tests so they no longer mention \`${flag}\` and still cover the kept behaviour.`,
    `- When you are done, the text \`${flag}\` must not appear anywhere under sample-app/src or sample-app/test.`,
    "- Leave every other flag, and sample-app/flags/approvals.json, as they are.",
    "- Touch nothing outside sample-app/.",
    "- Do not commit, push or switch branches; leave the changes in the working tree.",
    "- Run `node --test sample-app/test/*.test.mjs` and make sure every test passes before you finish.",
    wholeSuiteRule,
    "",
    ...commandRules
  ];
  if (files.length > 0) {
    parts.push("", `Files that mention \`${flag}\` now:`, ...files.map((file) => `- ${file}`));
  }
  pushBriefAndFailures(parts, brief, failures);
  if (sonarIssues.length > 0) {
    parts.push("", "## SonarQube issues to fix", "SonarQube Cloud reported these open issues in the files you changed. Fix each one:", ...sonarIssues.map((issue) => issueLine(issue)),
      "", "Fix the defect each issue points at, not only the warning: make the code do what its name, its comments and the retired branch say it should.",
      "Never change a comment or a test's expected values to match code that SonarQube flagged as wrong.");
  }
  return `${parts.join("\n")}\n`;
}

const janitorFilePattern = /^sample-app\/src\/[A-Za-z0-9_./-]+$/;

/**
 * The task text for the SonarQube janitor: fix exactly the listed issues in one sample-app/src file without
 * changing behaviour, plus the Scout's brief and what the previous round got wrong.
 */
export function sonarFixPrompt({ file, issues = [], brief = "", failures = [] }) {
  if (typeof file !== "string" || !janitorFilePattern.test(file) || file.includes("..")) {
    throw new TypeError(`The SonarQube janitor only fixes files under sample-app/src, got ${file}`);
  }
  if (!Array.isArray(issues) || issues.length === 0) {
    throw new TypeError("sonarFixPrompt needs at least one SonarQube issue");
  }
  const parts = [
    `Fix the open SonarQube issues listed below in \`${file}\`, and nothing else.`,
    "",
    "## SonarQube issues to fix",
    "SonarQube Cloud reports these open issues on main. Fix exactly these, each one:",
    ...issues.map((issue) => issueLine(issue)),
    "",
    "## Rules",
    "- This is a maintainability clean-up: the behaviour must not change. Same exports, same results, same errors for the same inputs.",
    `- Touch only \`${file}\` and, where a test needs adjusting, its tests in sample-app/test. Change no other file.`,
    "- Do not fix other issues, rename things, reformat or refactor beyond what these issues need.",
    "- Leave every feature flag check and sample-app/flags/approvals.json as they are.",
    "- Do not commit, push or switch branches; leave the changes in the working tree.",
    "- Run `node --test sample-app/test/*.test.mjs` and make sure every test passes before you finish.",
    wholeSuiteRule,
    "",
    ...commandRules
  ];
  pushBriefAndFailures(parts, brief, failures);
  return `${parts.join("\n")}\n`;
}
