// `npm run plug-test`: the pull-the-plug test in one command.
// It runs a short, fully offline demo shift in a temporary folder (a throwaway git repository with a local
// bare remote holding a copy of the frozen fixture test/fixtures/sample-app/ (never the live sample-app/, which
// the crew changes), the real supervisor and git operations, a fake Tirion, a fake GitHub pull request API, a
// fake SonarQube and GitHub Actions, and a scripted model), kills the shift process hard once the first flag's build step has
// finished, runs the same command again and checks from the logs that the shift picked up where it stopped
// and that no finished step ran twice. Prints PASS (exit 0) or FAIL and why (exit 1).
// `--keep` leaves the temporary folder in place for a closer look.
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FileOmegaDurableTaskJournalStore } from "@future-agi/omega-core";
import { FLAG_STEPS } from "../src/flag-workflow.mjs";
import { defaultRun } from "../src/git-workspace.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
/**
 * The storefront the demo shift works on: a frozen copy, so the test does not depend on which flags the crew
 * has already retired from the live sample-app/.
 */
export const SAMPLE_APP_SOURCE = fileURLToPath(new URL("../test/fixtures/sample-app", import.meta.url));
/** The demo repository's package.json: its `npm test` (the crew's local check) runs the storefront's tests. */
export const DEMO_PACKAGE_JSON = {
  name: "night-shift-plug-test", private: true, scripts: { test: "node --test sample-app/test/*.test.mjs" }
};
const shiftScript = fileURLToPath(new URL("./plug-test/demo-shift.mjs", import.meta.url));
const SHIFT_ID = "plug-test";
const TIME_LIMIT_MS = 115_000;
// The Omega session store is encrypted; a fixed key for this throwaway run keeps it away from ~/.omega.
const STORE_KEY = "5e".repeat(32);
// Never handed to the demo shift, although nothing in it would use them.
const SECRETS = ["SONAR_TOKEN", "DISCORD_WEBHOOK_URL", "GITHUB_TOKEN", "GH_TOKEN", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"];
const keepFolder = process.argv.includes("--keep");
// `--kill-after <step>`: pull the plug the moment that step of the first flag has finished, instead of in the
// SonarQube wait after the build. `--every-step` runs the whole test once per step boundary.
const killAfterArg = process.argv.includes("--kill-after") ? process.argv[process.argv.indexOf("--kill-after") + 1] : null;
/** Each crew step has a following node, including the output node after result. */
export const KILL_POINTS = FLAG_STEPS;

const say = (line = "") => console.log(line);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function readJsonLines(path) {
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const entries = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      entries.push(JSON.parse(line));
    } catch {
      // A line cut off by the kill.
    }
  }
  return entries;
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

function crewEnv(work) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of SECRETS) delete env[key];
  return {
    ...env,
    // Git sees only this run's own config: no signing, hooks or credential helpers from the host.
    GIT_CONFIG_GLOBAL: join(work, "gitconfig"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    OMEGA_STORE_KEY: STORE_KEY,
    PLUG_TEST_TIRION_LOG: join(work, "tirion-calls.jsonl")
  };
}

async function setUpRepository(work, env) {
  const git = (cwd, ...args) => defaultRun("git", args, { cwd, env });
  await writeFile(join(work, "gitconfig"), [
    "[user]", "\tname = Night Shift Plug Test", "\temail = plug-test@night-shift.invalid",
    "[init]", "\tdefaultBranch = main",
    "[core]", "\tautocrlf = false",
    "[commit]", "\tgpgsign = false", ""
  ].join("\n"));
  const remote = join(work, "remote.git");
  const seed = join(work, "seed");
  await git(work, "init", "--bare", "-b", "main", remote);
  await git(work, "init", "-b", "main", seed);
  await cp(SAMPLE_APP_SOURCE, join(seed, "sample-app"), { recursive: true });
  await writeFile(join(seed, "README.md"), "# Night Shift plug test\n\nA throwaway copy of test/fixtures/sample-app/.\n");
  await writeFile(join(seed, "package.json"), `${JSON.stringify(DEMO_PACKAGE_JSON, null, 2)}\n`);
  await git(seed, "add", "-A");
  await git(seed, "commit", "-q", "-m", "Copy of sample-app for the plug test");
  await git(seed, "remote", "add", "origin", remote);
  await git(seed, "push", "-q", "origin", "main");
  await git(work, "clone", "-q", remote, join(work, "repo"));
  await mkdir(join(work, "crew"), { recursive: true });
  return { remote, git };
}

/** Starts the demo shift as a child process and echoes its log lines, indented. */
function startShift(work, env, stopBefore) {
  const args = [shiftScript, work];
  if (stopBefore) args.push(stopBefore);
  const child = spawn(process.execPath, args, {
    cwd: root, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe", "ipc"]
  });
  const run = { child, done: false, stderr: "", killPoint: null };
  child.on("message", (message) => {
    if (message?.kind === "kill-point" && message.step === stopBefore) run.killPoint = message;
  });
  let pending = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => {
    pending += chunk;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop();
    for (const line of lines) if (line.trim()) say(`     | ${line}`);
  });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { run.stderr += chunk; });
  run.exited = new Promise((resolve) => {
    child.on("exit", (code, signal) => {
      run.done = true;
      if (pending.trim()) say(`     | ${pending}`);
      resolve({ code, signal });
    });
  });
  return run;
}

/** Kills the process (and anything it started) at once, with no chance to clean up. */
function killHard(child) {
  if (process.platform === "win32") {
    const result = spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { windowsHide: true });
    if (result.status === 0) return "taskkill /F";
  }
  child.kill("SIGKILL");
  return "SIGKILL";
}

/**
 * For an explicit boundary the demo worker waits before the next node executes. The default
 * demonstration instead uses the shift log to catch the deliberate wait inside publishing.
 */
async function waitForKillPoint(logPath, run, deadline, killAfter = null) {
  if (killAfter) {
    while (Date.now() < deadline) {
      if (run.done) return { error: "the shift ended before the plug could be pulled" };
      if (run.killPoint) return run.killPoint;
      await delay(25);
    }
    return { error: `the first flag's ${killAfter} step never finished` };
  }
  let built = null;
  while (Date.now() < deadline) {
    if (run.done) return { error: "the shift ended before the plug could be pulled" };
    const entries = await readJsonLines(logPath);
    built ??= entries.find((entry) => entry.step === "build" && entry.role === "Tirion" && entry.flag && !entry.error) ?? null;
    if (built && entries.some((entry) => entry.flag === built.flag && entry.role === "SonarQube" &&
      String(entry.message).startsWith("waiting for the analysis"))) {
      return { flag: built.flag };
    }
    await delay(100);
  }
  return { error: built ? "the shift never reached the SonarQube wait after the build step" : "the first flag's build step never finished" };
}

async function waitForExit(run, deadline) {
  const timer = sleep(Math.max(0, deadline - Date.now()), null, { ref: false });
  return Promise.race([run.exited, timer]);
}

function stepsIn(events, kind) {
  return events.filter((entry) => entry.event === kind && FLAG_STEPS.includes(entry.step)).map((entry) => entry.step);
}

function countBy(values) {
  const counts = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

/** Steps whose tool calls finished more than once in the Omega tool journal (one record per call key). */
async function journalRepeats(path) {
  const records = await new FileOmegaDurableTaskJournalStore(path).list();
  const succeeded = records.filter((record) => record.status === "succeeded");
  const counts = countBy(succeeded.map((record) => record.stepId));
  return {
    total: succeeded.length,
    repeated: Object.entries(counts).filter(([, count]) => count > 1).map(([step, count]) => `${step} x${count}`)
  };
}

async function verdict({ work, flag, killedAfter, eventsAtKill, restartRun, remoteMain, killAfter, tirionAtKill = 0 }) {
  const shiftDir = join(work, "crew", "runs", SHIFT_ID);
  const flagDir = join(shiftDir, "flags", flag);
  const state = await readJson(join(shiftDir, "shift.json"));
  const events = await readJsonLines(join(flagDir, "events.jsonl"));
  const log = await readJsonLines(join(shiftDir, "shift-log.jsonl"));
  const checks = [];
  const check = (ok, text, why) => checks.push({ ok: Boolean(ok), text, why });

  check(restartRun?.code === 0 && state?.finishedAt, "the restarted shift ran to the end",
    restartRun ? `it exited with code ${restartRun.code}${restartRun.signal ? ` (${restartRun.signal})` : ""}` : "it did not finish in time");

  const mustHaveRun = killAfter ?? "build";
  check(killedAfter.length > 0 && killedAfter.includes(mustHaveRun), `steps that ran before the kill: ${killedAfter.join(", ") || "none"}`,
    `the ${mustHaveRun} step had not finished when the plug was pulled`);

  const finished = countBy(stepsIn(events, "workflow.step.finished"));
  const wrong = FLAG_STEPS.filter((step) => finished[step] !== 1).map((step) => `${step} finished ${finished[step] ?? 0} times`);
  check(wrong.length === 0, `each of the ${FLAG_STEPS.length} steps finished exactly once (workflow.step.finished in events.jsonl)`, wrong.join("; "));

  let journal;
  try {
    journal = await journalRepeats(join(flagDir, "tools.json"));
  } catch (error) {
    journal = { total: 0, repeated: [], error: error.message };
  }
  check(!journal.error && journal.total > 0 && journal.repeated.length === 0,
    `each tool call finished exactly once in the tool journal (${journal.total} calls)`,
    journal.error ?? (journal.total === 0 ? "the tool journal is empty" : `repeated: ${journal.repeated.join(", ")}`));

  const after = events.slice(eventsAtKill);
  const startedAgain = stepsIn(after, "workflow.step.started").filter((step) => killedAfter.includes(step));
  check(startedAgain.length === 0, "no step that finished before the kill started again", `started again: ${startedAgain.join(", ")}`);

  const lastDone = killedAfter.at(-1) ?? null;
  if (killAfter) {
    check(lastDone === killAfter, `the kill landed at the requested boundary after ${killAfter}`,
      `the last finished step was ${lastDone ?? "none"}`);
  }
  const nodes = [...FLAG_STEPS, "final"];
  const expectedNext = nodes[nodes.indexOf(lastDone) + 1];
  const firstAfter = after.find((entry) => entry.event === "workflow.step.started")?.step ?? null;
  const restart = state?.restarts?.[0];
  if (!expectedNext) {
    // The flag finished before the kill landed: the restart must not touch it again.
    check(restart?.resumedFlag !== flag && firstAfter === null, `${flag} had finished before the kill; the restart left it alone`,
      `resumed ${restart?.resumedFlag ?? "no flag"}, first step after the restart: ${firstAfter ?? "none"}`);
  } else check(restart?.resumedFlag === flag && restart?.resumedStep === lastDone && firstAfter === expectedNext,
    `the shift resumed ${flag} from the next step: ${expectedNext}`,
    `resumed ${restart?.resumedFlag ?? "no flag"} after ${restart?.resumedStep ?? "no step"}, first step after the restart: ${firstAfter ?? "none"}`);

  check(state?.restarts?.length === 1 && restart?.at,
    `shift.json records the restart: ${restart ? JSON.stringify(restart) : "none"}`,
    `${state?.restarts?.length ?? 0} restart entries`);
  check(log.some((entry) => String(entry.message).startsWith("process stopped earlier; resuming (restart 1)")),
    "the shift log says it resumed after the stop", "no \"resuming (restart 1)\" line in shift-log.jsonl");

  const tirionCalls = await readJsonLines(join(work, "tirion-calls.jsonl"));
  // A Tirion session cut off by the kill (the kill landed inside the build step) is unfinished work: it runs once
  // more. A finished build is never run again.
  const buildCut = !killedAfter.includes("build");
  const expectedTirion = buildCut && tirionAtKill > 0 ? 2 : 1;
  check(tirionCalls.length === expectedTirion,
    buildCut && tirionAtKill > 0 ? "Tirion's session cut off by the kill ran once more, and only once" : "Tirion ran once and was not called again after the restart",
    `Tirion ran ${tirionCalls.length} times`);

  const entry = state?.flags?.[flag];
  const pulls = (await readJson(join(work, "pulls.json")))?.pulls ?? [];
  const own = pulls.filter((pr) => pr.head === `night-shift/${flag}`);
  check(own.length === 1 && own[0].mergeCommit, `one pull request was opened for ${flag}, reused after the restart and merged`,
    `${own.length} pull requests, ${own.filter((pr) => pr.mergeCommit).length} merged`);

  const sha = entry?.result?.merge?.sha;
  check(entry?.state === "merged" && sha && sha === remoteMain,
    `${flag} was merged once into main (${sha ? sha.slice(0, 7) : "no commit"})`,
    `the flag is ${entry?.state ?? "missing"}; main is at ${remoteMain ? remoteMain.slice(0, 7) : "unknown"}`);
  return checks;
}

async function main(killAfter = killAfterArg) {
  const started = Date.now();
  const deadline = started + TIME_LIMIT_MS;
  const work = await mkdtemp(join(tmpdir(), "night-shift-plug-test-"));
  const env = crewEnv(work);
  const runs = [];
  let failure = null;
  let checks = [];
  try {
    say("Night Shift plug test: start a shift, pull the plug mid-flag, start it again, and check nothing ran twice.");
    say("Everything runs offline in a temporary folder: fake Tirion, fake GitHub and SonarQube, scripted model, local git remote.");
    say();
    say(`1. Setting up a throwaway repository with a copy of test/fixtures/sample-app/ in ${work}`);
    const { remote, git } = await setUpRepository(work, env);

    say("2. Starting the shift (npm run shift, with the fakes)");
    const stopBefore = killAfter ? [...FLAG_STEPS, "final"][FLAG_STEPS.indexOf(killAfter) + 1] : null;
    const first = startShift(work, env, stopBefore);
    runs.push(first);
    const logPath = join(work, "crew", "runs", SHIFT_ID, "shift-log.jsonl");
    const point = await waitForKillPoint(logPath, first, deadline, killAfter);
    if (point.error) throw new Error(point.error);
    const how = killHard(first.child);
    await first.exited;
    const flagDir = join(work, "crew", "runs", SHIFT_ID, "flags", point.flag);
    const eventsAtKill = await readJsonLines(join(flagDir, "events.jsonl"));
    const killedAfter = [...new Set(stepsIn(eventsAtKill, "workflow.step.finished"))];
    const tirionAtKill = (await readJsonLines(join(work, "tirion-calls.jsonl"))).length;
    const inFlight = stepsIn(eventsAtKill, "workflow.step.started").filter((step) => !killedAfter.includes(step)).at(-1);
    say();
    say(`3. Pulled the plug at step ${inFlight ?? `after ${killedAfter.at(-1) ?? "the start"}`} of flag ${point.flag} (${how}, no clean-up)`);
    say(`   Finished before the kill: ${killedAfter.join(", ") || "nothing"}`);
    say();

    say("4. Restarting the same command");
    const second = startShift(work, env);
    runs.push(second);
    const restartRun = await waitForExit(second, deadline);
    if (!restartRun) {
      killHard(second.child);
      await second.exited;
    } else if (restartRun.code !== 0 && second.stderr.trim()) {
      say(`   The restarted shift said: ${second.stderr.trim().split(/\r?\n/).slice(-5).join(" / ")}`);
    }
    let remoteMain = null;
    try {
      remoteMain = String((await git(remote, "rev-parse", "main")).stdout).trim();
    } catch {
      // Reported by the merge check.
    }
    say();
    checks = await verdict({ work, flag: point.flag, killedAfter, eventsAtKill: eventsAtKill.length, restartRun, remoteMain, killAfter, tirionAtKill });
  } catch (error) {
    failure = error?.message ?? String(error);
  } finally {
    for (const run of runs) {
      if (!run.done) {
        killHard(run.child);
        await run.exited;
      }
    }
    if (keepFolder) say(`(Kept the temporary folder: ${work})`);
    else await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }

  say("5. Verdict");
  for (const { ok, text, why } of checks) say(`   ${ok ? "[ok]  " : "[FAIL]"} ${text}${ok || !why ? "" : ` - ${why}`}`);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const failed = checks.filter((item) => !item.ok);
  if (failure) failed.push({ text: failure });
  if (Date.now() - started > 120_000) failed.push({ text: `the test took ${seconds} s, more than 2 minutes` });
  say();
  if (failed.length === 0 && checks.length > 0) {
    say(`PASS: the shift survived a hard kill and finished without repeating any finished step (${seconds} s).`);
    process.exitCode = 0;
  } else {
    say(`FAIL: ${failed.map((item) => item.why && item.text ? `${item.text} (${item.why})` : item.text).join("; ")} (${seconds} s).`);
    for (const run of runs) if (run.stderr.trim()) say(`   stderr: ${run.stderr.trim().split(/\r?\n/).slice(-5).join(" / ")}`);
    process.exitCode = 1;
  }
}

async function everyStep() {
  const results = [];
  for (const step of KILL_POINTS) {
    say(`\n=== Kill right after step: ${step} ===`);
    await main(step);
    results.push({ step, ok: process.exitCode === 0 });
  }
  say("\nEvery step boundary:");
  for (const { step, ok } of results) say(`   ${ok ? "[ok]  " : "[FAIL]"} killed after ${step}: resumed, nothing repeated, one pull request, one merge`);
  process.exitCode = results.every((result) => result.ok) ? 0 : 1;
  say(process.exitCode === 0 ? `PASS at all ${results.length} boundaries.` : "FAIL at one boundary or more.");
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv.includes("--kill-after") && !KILL_POINTS.includes(killAfterArg)) {
    console.error(`--kill-after needs one of: ${KILL_POINTS.join(", ")}`);
    process.exitCode = 2;
  } else if (process.argv.includes("--every-step")) await everyStep();
  else await main();
}
