// One offline demo shift for `npm run plug-test`: the real supervisor (`runShift`) with the real git
// workspace operations on a temporary repository, the fake Tirion in ./fake-tirion.mjs, the fake GitHub pull
// request API in ./fake-github.mjs, a fake SonarQube that passes every gate after a short delay, GitHub
// Actions checks that pass, and a scripted Omega model. Nothing here reaches the network.
// With PLUG_TEST_SONAR_STATE set (`plug-test --during-repair`), SonarQube instead rejects the first commit it
// analyses (a failed gate with one open issue) and accepts every other commit; what it saw is kept in that file,
// so a killed and restarted shift sees the same verdicts.
// Usage: node scripts/plug-test/demo-shift.mjs <work-directory> [<step to stop before>]
//   <work-directory>/repo   a clone of a local bare remote holding a copy of test/fixtures/sample-app/
//   <work-directory>/crew   where runs/<shift>/ is written
// Running it again with the same directory resumes the shift, exactly like `npm run shift`.
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { functionModel } from "@future-agi/omega-core/testing";
import { createCrewDeps } from "../../src/crew-deps.mjs";
import { runFlagWorkflow } from "../../src/flag-workflow.mjs";
import { runShift } from "../../src/shift.mjs";
import { createFakeGitHub } from "./fake-github.mjs";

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

/** The one issue the rejecting SonarQube finds on the first commit it analyses. */
const REJECTED_ISSUE = {
  key: "PLUG-1", rule: "javascript:S1481", severity: "MINOR", type: "CODE_SMELL",
  message: "Remove the declaration of the unused local variable.", file: "sample-app/src/cart.mjs", line: 1
};

/**
 * A SonarQube that rejects the first commit it analyses and accepts the others. `stateFile` keeps that commit and
 * the commit last analysed for each pull request, which the gate and the issues are read for.
 */
function rejectingSonar(stateFile, passed) {
  const load = async () => {
    try {
      return JSON.parse(await readFile(stateFile, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return { rejected: null, analysed: {} };
      throw error;
    }
  };
  const save = async (state) => {
    const temporary = `${stateFile}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`);
    await rename(temporary, stateFile);
  };
  const rejects = async (pullRequestNumber) => {
    const state = await load();
    return Boolean(state.rejected) && state.analysed[pullRequestNumber] === state.rejected;
  };
  return {
    waitForPullRequestAnalysis: async ({ pullRequestNumber, revision }) => {
      await delay(SONAR_DELAY_MS);
      const state = await load();
      state.rejected ??= revision;
      state.analysed[pullRequestNumber] = revision;
      await save(state);
      return { status: "analysed", attempts: 1 };
    },
    readPullRequestGate: async ({ pullRequestNumber }) => ((await rejects(pullRequestNumber))
      ? { status: "failed", failedConditions: [{ metric: "new_violations", actual: "1", threshold: "0" }], url: SONAR_DASHBOARD }
      : { ...passed }),
    readPullRequestIssues: async ({ pullRequestNumber }) => ((await rejects(pullRequestNumber)) ? [{ ...REJECTED_ISSUE }] : [])
  };
}

/**
 * The crew's deps: real git in `<work>/repo`, the fake Tirion, pull requests on the fake GitHub (merged into
 * `<work>/remote.git`), GitHub Actions that always pass and a SonarQube that always passes (or, with
 * PLUG_TEST_SONAR_STATE, rejects the first commit).
 */
function demoDeps(work, stopBefore) {
  const real = createCrewDeps({
    root: join(work, "repo"), projectKey: "night-shift-plug-test", tirionBin: fakeTirion, tirionModel: "fake-tirion",
    githubRepository: "night-shift/plug-test",
    githubFetch: createFakeGitHub({ repo: join(work, "remote.git"), stateFile: join(work, "pulls.json") })
  });
  const passed = { status: "passed", failedConditions: [], url: SONAR_DASHBOARD };
  return {
    ...real,
    runFlagWorkflow: (options) => runFlagWorkflow({
      ...options,
      onEvent: async (event) => {
        if (event.kind !== "workflow.step.started" || event.nodeId !== stopBefore) return;
        // The preceding checkpoint is on disk and Omega awaits this callback before running the node.
        process.send({ kind: "kill-point", flag: options.flag, step: event.nodeId });
        await delay(10 * 60_000);
      }
    }),
    readMainGate: async () => ({ status: "passed", url: SONAR_DASHBOARD, metrics: [] }),
    readMainIssues: async () => [],
    waitForPullRequestAnalysis: async () => {
      await delay(SONAR_DELAY_MS);
      return { status: "analysed", attempts: 1 };
    },
    waitForBranchChecks: async () => ({ status: "passed", failedJobs: [], url: GITHUB_ACTIONS, attempts: 1 }),
    readPullRequestGate: async () => ({ ...passed }),
    readPullRequestIssues: async () => [],
    ...(process.env.PLUG_TEST_SONAR_STATE ? rejectingSonar(process.env.PLUG_TEST_SONAR_STATE, passed) : {})
  };
}

/** The scripted Omega model: one fixed, honest line per agent. */
function demoModel() {
  return functionModel({
    id: "plug-test-scripted",
    respond: (request) => {
      const text = JSON.stringify(request);
      if (text.includes("You are the Scout")) return "The flag is checked in checkout.mjs and shipping.mjs; keep the on branches and drop the legacy tests.";
      if (text.includes("You are the Gatekeeper")) return "The SonarQube pull request gate passed with no open issues, so the change may be merged.";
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
    now: clock.now, sleep: clock.sleep, deps: demoDeps(work, process.argv[3]), model: demoModel(),
    log: (role, message) => console.log(`${stamp()}  ${role.padEnd(10)} ${message.replaceAll("`", "")}`)
  });
}

try {
  await main();
} catch (error) {
  console.error(error?.stack ?? String(error));
  process.exitCode = 1;
}
