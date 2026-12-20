export function selectCandidate(snapshot) {
  if (
    typeof snapshot !== "object" ||
    snapshot === null ||
    !Array.isArray(snapshot.environments) ||
    snapshot.environments.length === 0 ||
    !Array.isArray(snapshot.flags)
  ) {
    throw new TypeError("Invalid envelope: missing or malformed properties");
  }

  const envSet = new Set();
  for (const env of snapshot.environments) {
    if (typeof env !== "string" || env.trim() === "" || envSet.has(env)) {
      throw new TypeError("Invalid envelope: environments must be unique non‑empty strings");
    }
    envSet.add(env);
  }

  const namePattern = /^[a-zA-Z][a-zA-Z0-9_-]*$/;
  const skipped = [];
  const eligible = [];
  const nameCounts = new Map();
  for (const flag of snapshot.flags) {
    const name = flag?.name;
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }

  for (const flag of snapshot.flags) {
    const name = typeof flag?.name === "string" ? flag.name : "(invalid name)";
    if (
      typeof flag !== "object" ||
      flag === null ||
      typeof flag.name !== "string" ||
      typeof flag.states !== "object" ||
      flag.states === null
    ) {
      skipped.push({ name, reason: "malformed flag definition" });
      continue;
    }

    if (name.startsWith("guildgate_")) {
      skipped.push({ name, reason: "excluded control flag" });
      continue;
    }

    if (!namePattern.test(name) || nameCounts.get(name) !== 1) {
      skipped.push({ name, reason: "invalid or duplicate flag name" });
      continue;
    }

    if (flag.type !== "boolean") {
      skipped.push({ name, reason: "only Boolean flags can be retired by this workflow" });
      continue;
    }
    if (flag.retirementApproved !== true) {
      skipped.push({ name, reason: "retirement has not been approved" });
      continue;
    }

    const envStates = flag.states;
    const missingEnv = [...envSet].find((env) => !Object.hasOwn(envStates, env));
    if (missingEnv) {
      skipped.push({ name, reason: `missing state for environment '${missingEnv}'` });
      continue;
    }

    let enabledValue = null;
    let allValid = true;
    for (const env of envSet) {
      const state = envStates[env];
      if (
        typeof state !== "object" ||
        state === null ||
        typeof state.enabled !== "boolean" ||
        typeof state.segmentOverrides !== "number" ||
        typeof state.identityOverrides !== "number"
      ) {
        allValid = false;
        break;
      }
      if (state.segmentOverrides !== 0 || state.identityOverrides !== 0) {
        allValid = false;
        break;
      }
      if (enabledValue === null) {
        enabledValue = state.enabled;
      } else if (state.enabled !== enabledValue) {
        allValid = false;
        break;
      }
    }

    if (!allValid) {
      skipped.push({ name, reason: "inconsistent or invalid environment states" });
      continue;
    }

    eligible.push({ name, enabled: enabledValue });
  }

  eligible.sort((a, b) => a.name.localeCompare(b.name));
  const [candidate = null, ...deferred] = eligible;
  for (const { name } of deferred) {
    skipped.push({ name, reason: "deferred to a later run" });
  }

  return {
    candidate,
    skipped,
  };
}
