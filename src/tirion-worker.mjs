import { resolve } from "node:path";
import {
  CommandSubagentRunner,
  FileSubagentSessionStore,
  LocalSandbox,
  SubagentSupervisor
} from "@future-agi/omega-core";
import { CONFIG, scopeLabel, searchPaths, testCommandText } from "./crew-config.mjs";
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

const maxDenials = 5;
const answerLimit = 1500;

/**
 * Reads Tirion's `tirion: session sess_...` line, its last `tirion: completed|failed|incomplete|cancelled ...` line,
 * and the `permission: <tool>, denied under fail-on-ask: <reason>` lines as `denials` (no duplicates, at most 5).
 */
export function parseTirionOutput(text) {
  let sessionId = null;
  let summary = null;
  const denials = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    const session = /^tirion: session (sess_[A-Za-z0-9_-]+)/.exec(trimmed);
    if (session) sessionId = session[1];
    if (/^tirion: (completed|failed|incomplete|cancelled)\b/.test(trimmed)) summary = trimmed;
    const denial = /^permission: ([^,]+), denied under fail-on-ask: (.+)$/.exec(trimmed);
    if (denial && denials.length < maxDenials) {
      const tool = denial[1].trim();
      const reason = denial[2].trim();
      if (!denials.some((known) => known.tool === tool && known.reason === reason)) denials.push({ tool, reason });
    }
  }
  return { sessionId, summary, denials };
}

/** Tirion's closing message: trimmed, and capped at 1500 characters. */
function answerOf(stdout) {
  const text = String(stdout ?? "").trim();
  return text.length > answerLimit ? `${text.slice(0, answerLimit - 1)}…` : text;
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
    const finalStdout = result?.stdout || stdout;
    const finalStderr = result?.stderr || stderr;
    const { sessionId, summary, denials } = parseTirionOutput(`${finalStdout}\n${finalStderr}`);
    const exitCode = result?.exitCode ?? null;
    return {
      status: record.status,
      exitCode,
      durationMs: result?.durationMs ?? Date.now() - startedAt,
      summary: summary ?? `no tirion summary line (${record.status}, exit code ${exitCode}${record.error ? `: ${record.error}` : ""})`,
      sessionId,
      denials,
      answer: answerOf(finalStdout),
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

/** "a", "a or b", "a, b or c". */
function orList(items) {
  if (items.length < 3) return items.join(" or ");
  return `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;
}

/** The app folder as the prompts name it: `sample-app/`, or the whole repository for `app.root` `.`. */
function areaOf(config) {
  return config.app.root === "." ? "the repository" : `${config.app.root}/`;
}

/** The test command in backticks, with the environment it needs, for a configured `commands.test`. */
function configuredTestCommand(config, repo) {
  const env = Object.entries(config.commands.test.env).map(([key, value]) => `${key}=${value}`);
  const note = env.length > 0 ? ` (with ${env.join(" ")} in the environment)` : "";
  return `\`${testCommandText(config, repo)}\`${note}`;
}

// Tirion runs with `--prompt-permission-mode fail-on-ask`, so every prompt keeps it to commands that need no approval.
function commandRules(config, repo) {
  const allowed = config.commands.test
    ? configuredTestCommand(config, repo)
    : `\`npm test\`, \`node --test ${config.app.test}/*.test.mjs\``;
  return [
    "## Commands",
    "Nobody can approve commands during this run, so anything that needs approval fails.",
    "- Read and edit files only with your file tools.",
    `- The only commands you may run are ${allowed} and plain \`git\` commands such as \`git status\` or \`git diff\`.`,
    "- No inline code: no `node -e` or `--eval`, no `$(...)` command substitution, and no piping code into an interpreter."
  ];
}

// The crew runs the whole suite before it pushes, and GitHub Actions runs it on the branch.
function testRules(config, repo) {
  const { root, test } = config.app;
  const outside = root === "." ? ""
    : ` If a failing test outside ${root}/ can only be fixed outside ${root}/, change nothing there and say so in your summary.`;
  if (config.commands.test) {
    return [`- Run ${configuredTestCommand(config, repo)} and make sure every test passes before you finish. The whole repository's tests must pass.${outside}`];
  }
  const whole = root === "." ? "- The whole repository's tests must pass: run `npm test` too."
    : `- The whole repository's tests must pass, not only ${root}'s: run \`npm test\` too.${outside}`;
  return [`- Run \`node --test ${test}/*.test.mjs\` and make sure every test passes before you finish.`, whole];
}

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
 * The task text for Tirion: retire one flag in the app folder (`config.app`), plus the Scout's brief and what the
 * previous round got wrong. `legacyTests`, the approver's exact titles of the tests that check only the behaviour
 * being removed, are named as the tests to delete. `repo` is the checkout (`{root}` in the test command). Tirion runs
 * with `--prompt-permission-mode fail-on-ask`, so the prompt keeps it to commands that need no approval.
 */
export function cleanupPrompt({
  flag, keep, files = [], brief = "", failures = [], sonarIssues = [], legacyTests = [], config = CONFIG, repo
}) {
  branchFor(flag);
  if (typeof keep !== "boolean") throw new TypeError(`keep must be a boolean, got ${keep}`);
  const kept = keep ? "on" : "off";
  const dropped = keep ? "off" : "on";
  const { src, test, approvals, alsoSearch } = config.app;
  const checks = config.flagUsage
    ? `- Wherever ${src} checks \`${flag}\`, keep the branch that runs when the flag is ${kept}, delete the branch for ${dropped}, and drop the check itself, negated checks included. ${config.flagUsage}`
    : `- Wherever ${src} checks \`${flag}\` (isEnabled("${flag}", ...), including negated checks such as !isEnabled(...)), keep the branch that runs when the flag is ${kept}, delete the branch for ${dropped}, and drop the check itself.`;
  const tests = legacyTests.length > 0
    ? [
      `- In ${test}, delete exactly the tests with these titles, which the approver named because they check only the legacy behaviour (the flag ${dropped}), and no other test:`,
      ...legacyTests.map((title) => `  - ${JSON.stringify(title)}`),
      `  Update the remaining tests so they no longer mention \`${flag}\` and still cover the kept behaviour.`
    ]
    : [`- In ${test}, delete only tests that exist solely for the legacy behaviour (the flag ${dropped}); update the remaining tests so they no longer mention \`${flag}\` and still cover the kept behaviour.`];
  const scope = config.app.root === "." ? "- Touch only the files that removing the flag needs." : `- Touch nothing outside ${scopeLabel(config)}.`;

  const parts = [
    `Remove the retired feature flag \`${flag}\` from ${areaOf(config)}.`,
    "",
    `The flag is retired as "${kept}": keep the behaviour the code has when \`${flag}\` is ${kept}, permanently.`,
    checks,
    ...(alsoSearch.length > 0 ? [`- The flag also appears in ${alsoSearch.join(", ")}: remove it there too.`] : []),
    "- Remove helpers, parameters and imports that become unused because of this, and nothing else.",
    ...tests,
    `- When you are done, the text \`${flag}\` must not appear anywhere under ${orList(searchPaths(config))}.`,
    `- Leave every other flag, and ${approvals}, as they are.`,
    scope,
    "- Do not commit, push or switch branches; leave the changes in the working tree.",
    ...testRules(config, repo),
    "",
    ...commandRules(config, repo)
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

const janitorFilePattern = /^[A-Za-z0-9_./-]+$/;

/**
 * The task text for the SonarQube janitor: fix exactly the listed issues in one file under the app's src folder
 * without changing behaviour, plus the Scout's brief and what the previous round got wrong.
 */
export function sonarFixPrompt({ file, issues = [], brief = "", failures = [], config = CONFIG, repo }) {
  const { src, test, approvals } = config.app;
  if (typeof file !== "string" || !file.startsWith(`${src}/`) || !janitorFilePattern.test(file.slice(src.length + 1)) || file.includes("..")) {
    throw new TypeError(`The SonarQube janitor only fixes files under ${src}, got ${file}`);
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
    `- Touch only \`${file}\` and, where a test needs adjusting, its tests in ${test}. Change no other file.`,
    "- Do not fix other issues, rename things, reformat or refactor beyond what these issues need.",
    `- Leave every feature flag check and ${approvals} as they are.`,
    "- Do not commit, push or switch branches; leave the changes in the working tree.",
    ...testRules(config, repo),
    "",
    ...commandRules(config, repo)
  ];
  pushBriefAndFailures(parts, brief, failures);
  return `${parts.join("\n")}\n`;
}
