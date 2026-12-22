const namePattern = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

function readEnvironments(approvals) {
  if (
    typeof approvals !== "object" ||
    approvals === null ||
    !Array.isArray(approvals.environments) ||
    approvals.environments.length === 0 ||
    !Array.isArray(approvals.flags)
  ) {
    throw new TypeError("Invalid envelope: missing or malformed properties");
  }
  const environments = new Set();
  for (const env of approvals.environments) {
    if (typeof env !== "string" || env.trim() === "" || environments.has(env)) {
      throw new TypeError("Invalid envelope: environments must be unique non-empty strings");
    }
    environments.add(env);
  }
  return environments;
}

// Returns the agreed enabled value, or null when any environment is invalid,
// still has overrides, or disagrees with the others.
function agreedState(states, environments) {
  let enabled = null;
  for (const env of environments) {
    const state = states[env];
    if (
      typeof state !== "object" ||
      state === null ||
      typeof state.enabled !== "boolean" ||
      typeof state.segmentOverrides !== "number" ||
      typeof state.identityOverrides !== "number" ||
      state.segmentOverrides !== 0 ||
      state.identityOverrides !== 0 ||
      (enabled !== null && state.enabled !== enabled)
    ) {
      return null;
    }
    enabled = state.enabled;
  }
  return enabled;
}

// The approver's exact titles of the tests that check only the behaviour being removed: a non-empty list of
// non-empty strings. Returns { legacyTests } (absent when the flag has none) or { reason } when the list is unusable.
function readLegacyTests(flag) {
  if (flag.legacyTests === undefined) return {};
  const titles = flag.legacyTests;
  if (!Array.isArray(titles) || titles.length === 0 || titles.some((title) => typeof title !== "string" || !title.trim())) {
    return { reason: "legacyTests must be a non-empty list of test titles" };
  }
  return { legacyTests: [...new Set(titles)] };
}

// Returns { keep, approvedAfterMinutes, legacyTests? } for a retirable flag or { reason } for a skipped one.
function evaluateFlag(flag, environments, nameCounts) {
  if (typeof flag !== "object" || flag === null || typeof flag.name !== "string" ||
    typeof flag.states !== "object" || flag.states === null) {
    return { reason: "malformed flag definition" };
  }
  const { name } = flag;
  if (name.startsWith("guildgate_")) return { reason: "excluded control flag" };
  if (!namePattern.test(name) || nameCounts.get(name) !== 1) {
    return { reason: "invalid or duplicate flag name" };
  }
  if (flag.type !== "boolean") {
    return { reason: "only Boolean flags can be retired by this workflow" };
  }
  if (flag.retirementApproved !== true) return { reason: "retirement has not been approved" };
  const { approvedAfterMinutes } = flag;
  if (typeof approvedAfterMinutes !== "number" || !Number.isFinite(approvedAfterMinutes) || approvedAfterMinutes < 0) {
    return { reason: "approval time is missing or invalid" };
  }
  const missingEnv = [...environments].find((env) => !Object.hasOwn(flag.states, env));
  if (missingEnv) return { reason: `missing state for environment '${missingEnv}'` };
  const keep = agreedState(flag.states, environments);
  if (keep === null) return { reason: "inconsistent or invalid environment states" };
  const legacy = readLegacyTests(flag);
  if (legacy.reason) return legacy;
  return { keep, approvedAfterMinutes, ...legacy };
}

function byApprovalThenName(a, b) {
  return a.approvedAfterMinutes - b.approvedAfterMinutes || a.name.localeCompare(b.name);
}

/**
 * Splits the flags in approvals.json into those due for retirement now, those whose
 * approval arrives later in the shift, and those that must never be touched.
 */
export function planFlags(approvals, { minutesSinceStart } = {}) {
  const environments = readEnvironments(approvals);
  if (typeof minutesSinceStart !== "number" || Number.isNaN(minutesSinceStart)) {
    throw new TypeError("minutesSinceStart must be a number");
  }
  const nameCounts = new Map();
  for (const flag of approvals.flags) {
    nameCounts.set(flag?.name, (nameCounts.get(flag?.name) ?? 0) + 1);
  }

  const due = [];
  const waiting = [];
  const skipped = [];
  for (const flag of approvals.flags) {
    const name = typeof flag?.name === "string" ? flag.name : "(invalid name)";
    const result = evaluateFlag(flag, environments, nameCounts);
    if (result.reason) {
      skipped.push({ name, reason: result.reason });
    } else if (result.approvedAfterMinutes <= minutesSinceStart) {
      due.push({ name, keep: result.keep, approvedAfterMinutes: result.approvedAfterMinutes, legacyTests: result.legacyTests });
    } else {
      waiting.push({ name, approvedAfterMinutes: result.approvedAfterMinutes });
    }
  }

  due.sort(byApprovalThenName);
  waiting.sort(byApprovalThenName);
  return {
    due: due.map(({ name, keep, legacyTests }) => ({ name, keep, ...(legacyTests ? { legacyTests } : {}) })),
    waiting,
    skipped
  };
}
