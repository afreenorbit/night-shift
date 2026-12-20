import { readFileSync } from "node:fs";

// Flag states live next to the source tree; resolve them relative to this module.
const APPROVALS_URL = new URL("../flags/approvals.json", import.meta.url);

// Reads approvals.json and returns { name: enabled } for one environment.
export function loadFlagStates(environment, approvalsUrl = APPROVALS_URL) {
  if (typeof environment !== "string" || environment.trim() === "") {
    throw new TypeError("environment must be a non-empty string");
  }
  const approvals = JSON.parse(readFileSync(approvalsUrl, "utf8"));
  if (!Array.isArray(approvals?.environments) || !Array.isArray(approvals.flags)) {
    throw new TypeError("approvals must list environments and flags");
  }
  if (!approvals.environments.includes(environment)) {
    throw new RangeError(`Unknown environment: ${environment}`);
  }

  const states = {};
  for (const flag of approvals.flags) {
    if (typeof flag?.name !== "string" || flag.name === "") {
      throw new TypeError("every flag needs a name");
    }
    const enabled = flag.states?.[environment]?.enabled;
    if (typeof enabled !== "boolean") {
      throw new TypeError(`Flag ${flag.name} has no boolean state for ${environment}`);
    }
    states[flag.name] = enabled;
  }
  return states;
}

export function loadProductionFlagStates() {
  return loadFlagStates("production");
}
