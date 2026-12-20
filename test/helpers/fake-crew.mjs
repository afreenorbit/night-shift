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
export const sampleIssue = {
  rule: "javascript:S1481", severity: "MINOR", message: "Remove unused variable", file: "sample-app/src/pricing.mjs", line: 12
};

export function createFakeDeps({
  scopes = [{ ok: true, changedFiles: ["sample-app/src/pricing.mjs"], problems: [] }],
  tests = [{ ok: true, output: "pass 9" }],
  gates = [passedGate],
  issues = [[]],
  analysis = { status: "analysed", attempts: 1 },
  merge = { status: "merged", sha: "f".repeat(40), attempts: 1 },
  approvals,
  mainGate = { status: "passed", url: "https://sonarcloud.io/summary/overall?id=x&branch=main" },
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
    waitForBranchAnalysis: async (args) => {
      record("waitForBranchAnalysis", args);
      return structuredClone(analysis);
    },
    readBranchGate: async ({ branch }) => {
      record("readBranchGate", { branch });
      return nextGate();
    },
    readBranchIssues: async ({ branch, files }) => {
      record("readBranchIssues", { branch, files });
      return nextIssues();
    },
    mergeToMain: async ({ dir }) => {
      record("mergeToMain", { dir });
      return structuredClone(merge);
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
