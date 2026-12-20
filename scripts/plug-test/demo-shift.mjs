// One offline demo shift for `npm run plug-test`: the real supervisor (`runShift`) with the real git
// workspace operations on a temporary repository, the fake Tirion in ./fake-tirion.mjs, a fake SonarQube
// that passes every gate after a short delay, GitHub Actions checks that pass, and a scripted Omega model.
// Nothing here reaches the network.
// Usage: node scripts/plug-test/demo-shift.mjs <work-directory>
//   <work-directory>/repo   a clone of a local bare remote holding a copy of test/fixtures/sample-app/
//   <work-directory>/crew   where runs/<shift>/ is written
// Running it again with the same directory resumes the shift, exactly like `npm run shift`.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { functionModel } from "@future-agi/omega-core/testing";
import { createCrewDeps } from "../../src/crew-deps.mjs";
import { runShift } from "../../src/shift.mjs";

const DEMO_SHIFT_ID = "plug-test";
const DEMO_HOURS = 0.5;
const DEMO_INTERVAL_MINUTES = 10;
const SONAR_DELAY_MS = 4_000;
const SONAR_DASHBOARD = "https://sonarcloud.io/dashboard?id=night-shift-plug-test";
const GITHUB_ACTIONS = "https://github.com/night-shift/plug-test/actions";

const fakeTirion = fileURLToPath(new URL("./fake-tirion.mjs", import.meta.url));

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The crew's deps: real git in `repo`, the fake Tirion, and a SonarQube and GitHub Actions that always pass. */
function demoDeps(repo) {
  const real = createCrewDeps({ root: repo, projectKey: "night-shift-plug-test", tirionBin: fakeTirion, tirionModel: "fake-tirion" });
  const passed = { status: "passed", failedConditions: [], url: SONAR_DASHBOARD };
  return {
    ...real,
    readMainGate: async () => ({ status: "passed", url: SONAR_DASHBOARD, metrics: [] }),
    waitForBranchAnalysis: async () => {
      await delay(SONAR_DELAY_MS);
      return { status: "analysed", attempts: 1 };
    },
    waitForBranchChecks: async () => ({ status: "passed", failedJobs: [], url: GITHUB_ACTIONS, attempts: 1 }),
    readBranchGate: async () => ({ ...passed }),
    readBranchIssues: async () => []
  };
}

/** The scripted Omega model: one fixed, honest line per agent. */
function demoModel() {
  return functionModel({
    id: "plug-test-scripted",
    respond: (request) => {
      const text = JSON.stringify(request);
      if (text.includes("You are the Scout")) return "The flag is checked in checkout.mjs and shipping.mjs; keep the on branches and drop the legacy tests.";
      if (text.includes("You are the Gatekeeper")) return "The SonarQube branch gate passed with no open issues, so the change may be merged.";
      return "The flag was removed, the checks and the SonarQube gate passed, and the change was merged into main.";
    }
  });
}

/**
 * A clock that runs in real time while the crew works, but skips the supervisor's sleeps, so a
 * half-hour shift is over in seconds once its work is done.
 */
function fastClock() {
  let skipped = 0;
  return { now: () => Date.now() + skipped, sleep: async (ms) => { skipped += ms; } };
}

async function main() {
  const work = process.argv[2];
  if (!work) {
    console.error("Usage: node scripts/plug-test/demo-shift.mjs <work-directory>");
    process.exit(2);
  }
  const clock = fastClock();
  const pad = (value) => String(value).padStart(2, "0");
  const stamp = () => {
    const date = new Date();
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  };
  await runShift({
    root: join(work, "crew"), shiftId: DEMO_SHIFT_ID, hours: DEMO_HOURS, intervalMinutes: DEMO_INTERVAL_MINUTES,
    now: clock.now, sleep: clock.sleep, deps: demoDeps(join(work, "repo")), model: demoModel(),
    log: (role, message) => console.log(`${stamp()}  ${role.padEnd(10)} ${message.replaceAll("`", "")}`)
  });
}

try {
  await main();
} catch (error) {
  console.error(error?.stack ?? String(error));
  process.exitCode = 1;
}
