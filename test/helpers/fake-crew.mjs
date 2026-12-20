// Fake side effects for the crew: nothing touches git, SonarQube or Tirion. Each list option is played
// back in order, and its last entry repeats.
function player(list) {
  const items = [...list];
  return () => structuredClone(items.length > 1 ? items.shift() : items[0]);
}

export const passedGate = { status: "passed", failedConditions: [], url: "https://sonarcloud.io/summary/overall?id=x" };
export const failedGate = {
  status: "failed", failedConditions: [{ metric: "new_coverage", actual: "61.0", threshold: "80" }],
  url: "https://sonarcloud.io/summary/overall?id=x"
};
export const passedChecks = { status: "passed", failedJobs: [], url: "https://github.com/afreenorbit/night-shift/actions/runs/1", attempts: 1 };
export const failedChecks = {
  status: "failed", failedJobs: [{ job: "tests", step: "Run npm test" }],
  url: "https://github.com/afreenorbit/night-shift/actions/runs/2", attempts: 2
};
export const sampleIssue = {
  rule: "javascript:S1481", severity: "MINOR", message: "Remove unused variable", file: "sample-app/src/pricing.mjs", line: 12
};

/** Open issues on main as readMainIssues returns them. */
export const mainIssues = [
  { key: "AX-1", rule: "javascript:S1488", severity: "MINOR", type: "CODE_SMELL", message: 'Immediately return this expression instead of assigning it to the temporary variable "amount".', file: "sample-app/src/pricing.mjs", line: 38 },
  { key: "AX-2", rule: "javascript:S1135", severity: "INFO", type: "CODE_SMELL", message: "Complete the task associated to this \"TODO\" comment.", file: "sample-app/src/pricing.mjs", line: 4 },
  { key: "AX-3", rule: "javascript:S3863", severity: "MINOR", type: "CODE_SMELL", message: "'./cart.mjs' imported multiple times.", file: "sample-app/src/checkout.mjs", line: 9 }
];

export function createFakeDeps({
  scopes = [{ ok: true, changedFiles: ["sample-app/src/pricing.mjs"], problems: [] }],
  tests = [{ ok: true, output: "pass 9" }],
  gates = [passedGate],
  issues = [[]],
  analysis = { status: "analysed", attempts: 1 },
  ci = [passedChecks],
  merge = { status: "merged", sha: "f".repeat(40), attempts: 1 },
  approvals,
  mainGate = { status: "passed", url: "https://sonarcloud.io/summary/overall?id=x&branch=main" },
  openOnMain = [[]],
  janitorScopes,
  fileIssues = [[]],
  onCall,
  overrides = {}
} = {}) {
  const calls = [];
  const record = (name, args) => {
    calls.push({ name, args });
    onCall?.(name, args);
  };
  const nextScope = player(scopes);
  const nextTests = player(tests);
  const nextGate = player(gates);
  const nextIssues = player(issues);
  const nextMainIssues = player(openOnMain);
  const nextJanitorScope = janitorScopes ? player(janitorScopes) : null;
  const nextFileIssues = player(fileIssues);
  const nextChecks = player(ci);
  let sessions = 0;
  let commits = 0;
  const deps = {
    grepFlag: async ({ flag }) => {
      record("grepFlag", { flag });
      return [`sample-app/src/pricing.mjs:3:  if (isEnabled("${flag}")) {`, `sample-app/test/pricing.test.mjs:9:  // ${flag}`];
    },
    openWorkspace: async ({ dir, flag }) => {
      record("openWorkspace", { dir, flag });
      return { dir, branch: `night-shift/${flag}`, reused: false };
    },
    runTirion: async ({ dir, task, storePath }) => {
      record("runTirion", { dir, task, storePath });
      sessions += 1;
      return { status: "succeeded", exitCode: 0, sessionId: `sess_${sessions}`, summary: "tirion: completed done", durationMs: 4, restarted: false };
    },
    checkScope: async ({ dir, flag }) => {
      record("checkScope", { dir, flag });
      return nextScope();
    },
    runTests: async ({ dir }) => {
      record("runTests", { dir });
      return nextTests();
    },
    commitAndPush: async ({ dir, flag, message }) => {
      record("commitAndPush", { dir, flag, message });
      commits += 1;
      return String(commits).repeat(40);
    },
    waitForBranchAnalysis: async ({ signal, ...args }) => {
      record("waitForBranchAnalysis", args);
      return structuredClone(analysis);
    },
    waitForPullRequestAnalysis: async ({ signal, ...args }) => {
      record("waitForPullRequestAnalysis", args);
      return structuredClone(analysis);
    },
    waitForBranchChecks: async ({ signal, ...args }) => {
      record("waitForBranchChecks", args);
      return nextChecks();
    },
    readBranchGate: async ({ branch }) => {
      record("readBranchGate", { branch });
      return nextGate();
    },
    readPullRequestGate: async (args) => {
      record("readPullRequestGate", args);
      return nextGate();
    },
    readBranchIssues: async ({ branch, files }) => {
      record("readBranchIssues", { branch, files });
      return nextIssues();
    },
    readPullRequestIssues: async (args) => {
      record("readPullRequestIssues", args);
      return nextIssues();
    },
    readPullRequestFileIssues: async (args) => {
      record("readPullRequestFileIssues", args);
      return nextFileIssues();
    },
    mergeToMain: async ({ dir }) => {
      record("mergeToMain", { dir });
      return structuredClone(merge);
    },
    findOrOpenPullRequest: async (args) => {
      record("findOrOpenPullRequest", args);
      return { number: 1, html_url: "https://github.com/afreenorbit/night-shift/pull/1", sha: "1".repeat(40), title: "PR" };
    },
    mergePullRequest: async (args) => {
      record("mergePullRequest", args);
      return { merged: true, sha: args.sha ?? "1".repeat(40) };
    },
    closePullRequest: async (args) => {
      record("closePullRequest", args);
      return { closed: true };
    },
    commentOnPullRequest: async (args) => {
      record("commentOnPullRequest", args);
      return { commented: true };
    },
    updateLocalMain: async (args) => {
      record("updateLocalMain", args);
      return { updated: true, sha: "1".repeat(40) };
    },
    closeWorkspace: async ({ dir }) => {
      record("closeWorkspace", { dir });
      return { removed: true };
    },
    readApprovals: async () => {
      record("readApprovals", {});
      return structuredClone(approvals);
    },
    readMainGate: async () => {
      record("readMainGate", {});
      return structuredClone(mainGate);
    },
    readMainIssues: async () => {
      record("readMainIssues", {});
      return nextMainIssues();
    },
    checkJanitorScope: async ({ dir, file }) => {
      record("checkJanitorScope", { dir, file });
      return nextJanitorScope ? nextJanitorScope() : { ok: true, changedFiles: [file], problems: [] };
    },
    readBranchFileIssues: async ({ branch, file }) => {
      record("readBranchFileIssues", { branch, file });
      return nextFileIssues();
    },
    ...overrides
  };
  return {
    deps,
    calls,
    count: (name) => calls.filter((call) => call.name === name).length,
    names: () => calls.map((call) => call.name)
  };
}

const state = (enabled) => ({ enabled, segmentOverrides: 0, identityOverrides: 0 });

/** An approvals.json envelope; `flags` maps a name to `[approvedAfterMinutes, keep]`, or `null` for never approved. */
export function approvalsFor(flags) {
  return {
    environments: ["staging", "production"],
    flags: Object.entries(flags).map(([name, spec]) => ({
      name, type: "boolean",
      retirementApproved: spec !== null,
      approvedAfterMinutes: spec === null ? null : spec[0],
      states: { staging: state(spec?.[1] ?? true), production: state(spec?.[1] ?? true) }
    }))
  };
}
